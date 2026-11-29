import path from 'node:path';
import { createRequire } from 'node:module';

const requireFromApi = createRequire(__filename);

type FileAttributeTagInfo = {
    FileAttributes: number;
    ReparseTag: number;
};

type Win32PathBindings = {
    getDriveTypeW: (rootPathName: string) => number;
    createFileW: (
        fileName: string,
        desiredAccess: number,
        shareMode: number,
        securityAttributes: null,
        creationDisposition: number,
        flagsAndAttributes: number,
        templateFile: null
    ) => bigint | null;
    getFileInformationByHandleEx: (
        handle: bigint,
        informationClass: number,
        fileInformation: FileAttributeTagInfo,
        bufferSize: number
    ) => number;
    closeHandle: (handle: bigint) => number;
    getLastError: () => number;
    invalidHandleValue: bigint;
    fileAttributeTagInfoSize: number;
};

let bindings: Win32PathBindings | undefined;

const getWin32PathBindings = (): Win32PathBindings => {
    if (bindings) {
        return bindings;
    }

    // Load native code only for the Windows desktop profile. Website runtime
    // behavior and non-Windows development do not depend on Koffi.
    const koffi = requireFromApi('koffi') as typeof import('koffi');
    const kernel32 = koffi.load('kernel32.dll');
    const HANDLE = koffi.pointer('HANDLE', koffi.opaque());
    const FILE_ATTRIBUTE_TAG_INFO = koffi.struct('FILE_ATTRIBUTE_TAG_INFO', {
        FileAttributes: 'uint32_t',
        ReparseTag: 'uint32_t',
    });

    bindings = {
        getDriveTypeW: kernel32.func('__stdcall', 'GetDriveTypeW', 'uint32_t', [
            'str16',
        ]) as Win32PathBindings['getDriveTypeW'],
        createFileW: kernel32.func('__stdcall', 'CreateFileW', HANDLE, [
            'str16',
            'uint32_t',
            'uint32_t',
            'void *',
            'uint32_t',
            'uint32_t',
            HANDLE,
        ]) as Win32PathBindings['createFileW'],
        getFileInformationByHandleEx: kernel32.func('__stdcall', 'GetFileInformationByHandleEx', 'int', [
            HANDLE,
            'int',
            koffi.out(koffi.pointer(FILE_ATTRIBUTE_TAG_INFO)),
            'uint32_t',
        ]) as Win32PathBindings['getFileInformationByHandleEx'],
        closeHandle: kernel32.func('__stdcall', 'CloseHandle', 'int', [HANDLE]) as Win32PathBindings['closeHandle'],
        getLastError: kernel32.func('__stdcall', 'GetLastError', 'uint32_t', []) as Win32PathBindings['getLastError'],
        invalidHandleValue: (1n << BigInt(koffi.sizeof('void *') * 8)) - 1n,
        fileAttributeTagInfoSize: koffi.sizeof(FILE_ATTRIBUTE_TAG_INFO),
    };

    return bindings;
};

const toWin32Path = (candidatePath: string): string => {
    const resolvedPath = path.win32.resolve(candidatePath);
    if (resolvedPath.startsWith('\\\\?\\') || resolvedPath.startsWith('\\\\.\\')) {
        throw new Error('Desktop data paths cannot use Windows device namespaces');
    }

    // Keep the ordinary Win32 path form used by Node's lstat/realpath checks.
    // The extended \?\ namespace changes trailing-dot/space parsing and can
    // cause the FFI query to inspect a different name than Node will use.
    return resolvedPath;
};

/**
 * Inspect the final component without following its reparse point. Call this
 * for every existing path component, from the volume root down, so junctions
 * and other reparse types are rejected even when Node does not classify them
 * as symbolic links. This is a preflight check; it does not bind later Node
 * filesystem operations to this handle and therefore does not remove the
 * same-user check/use race.
 */
export const assertNotWindowsReparsePoint = (candidatePath: string): void => {
    if (process.platform !== 'win32') {
        return;
    }

    const api = getWin32PathBindings();
    const handle = api.createFileW(
        toWin32Path(candidatePath),
        0,
        0x00000001 | 0x00000002 | 0x00000004,
        null,
        3,
        0x00200000 | 0x02000000,
        null
    );

    if (handle === null || handle === api.invalidHandleValue) {
        const errorCode = api.getLastError();
        throw new Error(`Unable to inspect a Windows desktop data path (Win32 error ${errorCode})`);
    }

    let operationError: unknown;
    let hasOperationError = false;
    try {
        const fileInformation: FileAttributeTagInfo = {
            FileAttributes: 0,
            ReparseTag: 0,
        };
        const querySucceeded = api.getFileInformationByHandleEx(
            handle,
            9,
            fileInformation,
            api.fileAttributeTagInfoSize
        );

        if (!querySucceeded) {
            const errorCode = api.getLastError();
            throw new Error(`Unable to inspect a Windows desktop data path (Win32 error ${errorCode})`);
        }

        if ((fileInformation.FileAttributes & 0x00000400) !== 0) {
            throw new Error('Desktop data paths cannot contain Windows reparse points');
        }
    } catch (error) {
        operationError = error;
        hasOperationError = true;
    }

    if (!api.closeHandle(handle)) {
        const errorCode = api.getLastError();
        const closeError = new Error(`Unable to close a Windows desktop path handle (Win32 error ${errorCode})`);
        if (hasOperationError) {
            throw new AggregateError(
                [operationError, closeError],
                'Windows data-path inspection and handle cleanup both failed'
            );
        }
        throw closeError;
    }

    if (hasOperationError) {
        throw operationError;
    }
};

/** Reject path namespace prefixes before they can alter lexical containment. */
export const assertNoWindowsDeviceNamespace = (candidatePath: string): void => {
    if (process.platform !== 'win32') {
        return;
    }

    const normalizedPath = candidatePath.replace(/\//gu, '\\');
    if (
        normalizedPath.startsWith('\\\\?\\') ||
        normalizedPath.startsWith('\\\\.\\') ||
        normalizedPath.startsWith('\\??\\')
    ) {
        throw new Error('Desktop data paths cannot use Windows device namespaces');
    }
};

/** Reject Windows path components whose Win32 interpretation is not a file name. */
export const assertSafeWindowsPathComponents = (candidatePath: string): void => {
    if (process.platform !== 'win32') {
        return;
    }

    assertNoWindowsDeviceNamespace(candidatePath);
    const normalizedPath = path.win32.resolve(candidatePath);
    const pathRoot = path.win32.parse(normalizedPath).root;
    const pathSegments = normalizedPath.slice(pathRoot.length).split(path.win32.sep).filter(Boolean);
    const reservedDeviceName = /^(?:CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|COM[1-9¹²³]|LPT[1-9¹²³])$/iu;
    const forbiddenNameCharacter = /[<>:"|?*]/u;

    for (const segment of pathSegments) {
        if (segment.endsWith('.') || segment.endsWith(' ')) {
            throw new Error('Desktop data path components cannot end with a period or space');
        }
        if (
            forbiddenNameCharacter.test(segment) ||
            Array.from(segment).some(character => character.charCodeAt(0) <= 0x1f)
        ) {
            throw new Error('Desktop data path components contain a reserved Windows character');
        }

        const baseName = segment.split('.', 1)[0].replace(/[ .]+$/gu, '');
        if (reservedDeviceName.test(baseName)) {
            throw new Error('Desktop data paths cannot use reserved Windows device names');
        }
    }
};

/** Desktop-owned data must stay on the user's local fixed volume. */
export const assertLocalWindowsDataVolume = (candidatePath: string): void => {
    if (process.platform !== 'win32') {
        return;
    }

    const normalizedPath = candidatePath.replace(/\//gu, '\\');
    if (normalizedPath.startsWith('\\\\')) {
        throw new Error('Desktop data roots cannot use a Windows network share');
    }

    const rootPath = path.win32.parse(normalizedPath).root;
    if (!/^[a-z]:\\$/iu.test(rootPath)) {
        throw new Error('Desktop data roots must resolve to a local Windows drive');
    }

    // GetDriveTypeW returns DRIVE_REMOTE (4) for mapped network drives. Fail
    // closed for unknown, invalid, and non-fixed roots as well.
    if (getWin32PathBindings().getDriveTypeW(rootPath) !== 3) {
        throw new Error('Desktop data roots must be on a local fixed Windows volume');
    }
};
