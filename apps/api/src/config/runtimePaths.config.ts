import path from 'node:path';
import { chmodSync, lstatSync, mkdirSync, realpathSync } from 'node:fs';
import {
    assertNoWindowsDeviceNamespace,
    assertLocalWindowsDataVolume,
    assertNotWindowsReparsePoint,
    assertSafeWindowsPathComponents,
} from './windowsReparsePoint.config';

// Desktop supervision supplies an absolute per-user directory before startup.
// Retain cwd-based storage for existing website deployments.
const configuredDataDir = process.env.DOZU_DATA_DIR;
const configuredRuntimeProfile = process.env.DOZU_RUNTIME_PROFILE;
const hasParentPathComponent = (candidatePath: string): boolean =>
    candidatePath.split(/[\\/]+/u).some(segment => segment === '..');

if (configuredRuntimeProfile && !['website', 'desktop'].includes(configuredRuntimeProfile)) {
    throw new Error('DOZU_RUNTIME_PROFILE must be either website or desktop');
}
if (configuredRuntimeProfile === 'desktop' && !configuredDataDir) {
    throw new Error('Desktop runtime requires DOZU_DATA_DIR; refusing to fall back to the working directory');
}
if (configuredRuntimeProfile === 'desktop' && configuredDataDir && hasParentPathComponent(configuredDataDir)) {
    throw new Error('Desktop data paths cannot contain parent-directory components');
}
if (configuredDataDir && !path.isAbsolute(configuredDataDir)) {
    throw new Error('DOZU_DATA_DIR must be an absolute directory');
}

// DOZU_DATA_DIR has historically allowed website deployments to relocate
// storage. Require the explicit runtime profile so that custom website roots
// keep website path defaults and are not mistaken for desktop installs.
export const isDesktopRuntime = configuredRuntimeProfile === 'desktop';
if (isDesktopRuntime && configuredDataDir) {
    assertNoWindowsDeviceNamespace(configuredDataDir);
    assertLocalWindowsDataVolume(configuredDataDir);
}
export const dataDir = path.resolve(configuredDataDir || process.cwd());
if (isDesktopRuntime) {
    assertSafeWindowsPathComponents(dataDir);
}

const isMissingPathError = (error: unknown): boolean =>
    typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';

const isPathInside = (rootPath: string, candidatePath: string): boolean => {
    const relativePath = path.relative(rootPath, candidatePath);
    return (
        relativePath === '' ||
        (relativePath !== '..' && !relativePath.startsWith(`..${path.sep}`) && !path.isAbsolute(relativePath))
    );
};

const assertNoLinkedDirectoryComponents = (candidatePath: string): void => {
    const resolvedPath = path.resolve(candidatePath);
    const pathRoot = path.parse(resolvedPath).root;
    const rootStats = lstatSync(pathRoot);
    assertNotWindowsReparsePoint(pathRoot);
    if (!rootStats.isDirectory() || rootStats.isSymbolicLink()) {
        throw new Error('Desktop data paths must start at a real filesystem directory');
    }

    let currentPath = pathRoot;
    for (const segment of path.relative(pathRoot, resolvedPath).split(path.sep).filter(Boolean)) {
        currentPath = path.join(currentPath, segment);
        let stats: ReturnType<typeof lstatSync>;
        try {
            stats = lstatSync(currentPath);
        } catch (error) {
            if (isMissingPathError(error)) {
                return;
            }
            throw error;
        }

        assertNotWindowsReparsePoint(currentPath);
        if (stats.isSymbolicLink() || !stats.isDirectory()) {
            throw new Error('Desktop data roots cannot contain links or non-directory components');
        }
    }
};

export const assertOwnedDataPath = (candidatePath: string): string => {
    if (isDesktopRuntime) {
        if (hasParentPathComponent(candidatePath)) {
            throw new Error('Desktop data paths cannot contain parent-directory components');
        }
        assertNoWindowsDeviceNamespace(candidatePath);
    }
    const resolvedPath = path.resolve(dataDir, candidatePath);
    if (isDesktopRuntime) {
        assertSafeWindowsPathComponents(resolvedPath);
        if (!isPathInside(dataDir, resolvedPath)) {
            throw new Error('Desktop runtime paths must remain inside DOZU_DATA_DIR');
        }
    }
    return resolvedPath;
};

export const resolveDataPath = (configuredPath: string | undefined, fallback: string): string => {
    // Website deployments historically support cwd-relative and absolute path
    // overrides. Desktop processes are restricted to their app-owned data root.
    return assertOwnedDataPath(configuredPath || fallback);
};

/**
 * Create or validate an app-owned directory. Desktop mode walks each path
 * component so an existing symlink or junction cannot redirect writes outside
 * the per-user data root. Website deployments keep their existing mkdir behavior.
 */
export const ensureOwnedDataDirectory = (directoryPath: string): string => {
    const resolvedPath = assertOwnedDataPath(directoryPath);
    if (!isDesktopRuntime) {
        mkdirSync(resolvedPath, { recursive: true });
        return resolvedPath;
    }

    assertNoLinkedDirectoryComponents(dataDir);
    mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    assertNoLinkedDirectoryComponents(dataDir);

    const canonicalRoot = realpathSync.native(dataDir);
    if (process.platform !== 'win32') {
        chmodSync(dataDir, 0o700);
    }

    const relativePath = path.relative(dataDir, resolvedPath);
    // Continue from each canonical directory so later checks do not traverse
    // an alias that was resolved while validating an earlier component.
    let currentPath = canonicalRoot;
    for (const segment of relativePath.split(path.sep).filter(Boolean)) {
        currentPath = path.join(currentPath, segment);
        try {
            lstatSync(currentPath);
        } catch (error) {
            if (!isMissingPathError(error)) {
                throw error;
            }
            mkdirSync(currentPath, { mode: 0o700 });
        }

        const stats = lstatSync(currentPath);
        assertNotWindowsReparsePoint(currentPath);
        if (!stats.isDirectory() || stats.isSymbolicLink()) {
            throw new Error('Desktop data paths cannot contain links or non-directory components');
        }

        const canonicalPath = realpathSync.native(currentPath);
        if (!isPathInside(canonicalRoot, canonicalPath)) {
            throw new Error('Desktop data paths must remain inside the canonical data root');
        }
        currentPath = canonicalPath;
        if (process.platform !== 'win32') {
            chmodSync(currentPath, 0o700);
        }
    }

    return currentPath;
};

/**
 * Validate an existing app-owned file before reading or deleting it. Desktop
 * mode rejects symlink components and checks each canonical target remains
 * inside the data root. A new output is accepted only when its final leaf is
 * missing and its existing parent has passed the same checks.
 */
export const assertOwnedDataFilePath = (filePath: string, allowMissing = false): string => {
    const resolvedPath = assertOwnedDataPath(filePath);
    if (!isDesktopRuntime) {
        return resolvedPath;
    }

    assertNoLinkedDirectoryComponents(dataDir);
    const canonicalRoot = realpathSync.native(dataDir);
    const relativePath = path.relative(dataDir, resolvedPath);
    const segments = relativePath.split(path.sep).filter(Boolean);
    if (segments.length === 0) {
        throw new Error('Desktop data file paths must name a file beneath DOZU_DATA_DIR');
    }

    let currentPath = canonicalRoot;
    for (let index = 0; index < segments.length; index++) {
        currentPath = path.join(currentPath, segments[index]);
        let stats: ReturnType<typeof lstatSync>;
        try {
            stats = lstatSync(currentPath);
        } catch (error) {
            if (allowMissing && isMissingPathError(error)) {
                if (index === segments.length - 1) {
                    return currentPath;
                }
                throw new Error('Desktop output parent directories must exist before validating a new file');
            }
            throw error;
        }

        assertNotWindowsReparsePoint(currentPath);
        const isFinalSegment = index === segments.length - 1;
        if (stats.isSymbolicLink() || (isFinalSegment ? !stats.isFile() : !stats.isDirectory())) {
            throw new Error('Desktop data file paths cannot contain links or non-file components');
        }

        const canonicalCurrentPath = realpathSync.native(currentPath);
        if (!isPathInside(canonicalRoot, canonicalCurrentPath)) {
            throw new Error('Desktop data file paths must remain inside the canonical data root');
        }
        currentPath = canonicalCurrentPath;
    }

    return currentPath;
};

/**
 * Validate the final leaf generated for a desktop disk-backed upload. Multer
 * writes after this preflight, so path replacement between validation and use
 * remains part of the documented same-user race boundary.
 */
export const assertOwnedDataFilename = (directoryPath: string, filename: string): string => {
    if (!isDesktopRuntime) {
        return filename;
    }
    if (!filename || filename === '.' || filename === '..' || path.basename(filename) !== filename) {
        throw new Error('Desktop upload filenames must be a single safe path component');
    }

    assertOwnedDataFilePath(path.join(directoryPath, filename), true);
    return filename;
};

export const runtimePaths = {
    logs: resolveDataPath(process.env.LOG_DIR, 'logs'),
    uploads: resolveDataPath(process.env.UPLOAD_DIR, isDesktopRuntime ? 'files/uploads' : 'uploads'),
    convertUploads: resolveDataPath(
        process.env.UPLOAD_CONVERT_FILE_DIR,
        isDesktopRuntime ? 'files/conversion/incoming' : 'uploads/convert'
    ),
    convertOutputs: resolveDataPath(
        process.env.OUTPUT_CONVERT_FILE_DIR,
        isDesktopRuntime ? 'files/conversion/outgoing' : 'outputs/convert'
    ),
};

if (isDesktopRuntime) {
    Object.values(runtimePaths).forEach(ensureOwnedDataDirectory);
}
