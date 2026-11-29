import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import sanitize from 'sanitize-filename';
import { v4 as uuidv4 } from 'uuid';
import { IFileService } from '@/types/convert.types';
import logger from '@/utils/logger';
import {
    assertOwnedDataFilePath,
    assertOwnedDataPath,
    ensureOwnedDataDirectory,
    isDesktopRuntime,
} from '@/config/runtimePaths.config';

const writeFileAsync = promisify(fs.writeFile);
const readFileAsync = promisify(fs.readFile);
const unlinkAsync = promisify(fs.unlink);

/**
 * File service for handling file operations
 * Implements Single Responsibility Principle
 */
export class FileService implements IFileService {
    async saveFile(buffer: Buffer, filepath: string): Promise<void> {
        try {
            let targetPath = filepath;
            if (isDesktopRuntime) {
                targetPath = assertOwnedDataPath(filepath);
                ensureOwnedDataDirectory(path.dirname(targetPath));
                targetPath = assertOwnedDataFilePath(targetPath, true);
            }
            await writeFileAsync(targetPath, buffer);
        } catch (error) {
            throw new Error(`Failed to save file: ${error instanceof Error ? error.message : 'Unknown error'}`);
        }
    }

    async readFile(filepath: string): Promise<Buffer> {
        try {
            const sourcePath = isDesktopRuntime ? assertOwnedDataFilePath(filepath) : filepath;
            return await readFileAsync(sourcePath);
        } catch (error) {
            throw new Error(`Failed to read file: ${error instanceof Error ? error.message : 'Unknown error'}`);
        }
    }

    async deleteFile(filepath: string, rootDir: string): Promise<void> {
        let resolvedPath: string;
        let managedRoot = rootDir;

        try {
            if (isDesktopRuntime) {
                // Validate the caller's raw path before path.resolve can erase `..` components.
                assertOwnedDataPath(filepath);
                managedRoot = ensureOwnedDataDirectory(rootDir);
            }
            const candidatePath = path.resolve(managedRoot, filepath);
            if (isDesktopRuntime) {
                assertOwnedDataFilePath(candidatePath);
            }
            resolvedPath = fs.realpathSync(candidatePath);
        } catch (error) {
            // If the file doesn't exist, realpathSync will throw
            const errorCode =
                typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined;
            if (isDesktopRuntime && errorCode !== 'ENOENT') {
                logger.error(
                    `Refusing to delete an unowned desktop file: ${error instanceof Error ? error.message : String(error)}`
                );
            }
            return;
        }

        const rootResolved = fs.realpathSync(managedRoot);

        const relativePath = path.relative(rootResolved, resolvedPath);
        const pathIsOutsideRoot = relativePath === '..'
            || relativePath.startsWith(`..${path.sep}`)
            || path.isAbsolute(relativePath);

        if (pathIsOutsideRoot || relativePath === '') {
            logger.error(`Attempted to delete file outside allowed directory: ${resolvedPath}`);
            return;
        }

        if (!this.fileExists(resolvedPath)) {
            return;
        }

        try {
            const pathToDelete = isDesktopRuntime ? assertOwnedDataFilePath(resolvedPath, true) : resolvedPath;
            await unlinkAsync(pathToDelete);
        } catch (error) {
            // Log error but don't throw - cleanup is best effort
            logger.error(`Failed to delete file ${resolvedPath}:`, error);
        }
    }

    fileExists(filepath: string): boolean {
        const pathToCheck = isDesktopRuntime ? assertOwnedDataFilePath(filepath, true) : filepath;
        return fs.existsSync(pathToCheck);
    }

    ensureDirectoryExists(dirPath: string): void {
        if (isDesktopRuntime) {
            ensureOwnedDataDirectory(dirPath);
            return;
        }
        if (!fs.existsSync(dirPath)) {
            fs.mkdirSync(dirPath, { recursive: true });
        }
    }

    generateUniqueFilename(originalName: string, extension: string): string {
        const sanitizedName = sanitize(originalName);
        const baseName = path.parse(sanitizedName).name;
        return `${baseName}-${uuidv4()}${extension}`;
    }
}

export const fileService = new FileService();
