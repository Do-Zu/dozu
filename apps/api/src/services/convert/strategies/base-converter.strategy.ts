import fs from 'fs';
import path from 'node:path';
import { IFileConverter } from '@/types/convert.types';
import { CONVERT_CONFIG } from '../config/convert.config';
import { BadRequest, Forbidden } from '@/core/error';
import {
    assertOwnedDataFilePath,
    assertOwnedDataPath,
    ensureOwnedDataDirectory,
    isDesktopRuntime,
} from '@/config/runtimePaths.config';

/**
 * Abstract base class for file converters
 * Implements Template Method pattern
 */
export abstract class BaseFileConverter implements IFileConverter {
    protected abstract supportedExtensions: string[];

    abstract convert(inputPath: string, outputPath: string): Promise<void>;

    supports(extension: string): boolean {
        return this.supportedExtensions.includes(extension.toLowerCase());
    }

    protected validateInput(inputPath: string): string {
        if (!inputPath) {
            throw new BadRequest('Input path is required');
        }

        const uploadDir = CONVERT_CONFIG.UPLOAD_DIR;

        if (isDesktopRuntime) {
            const managedUploadDir = ensureOwnedDataDirectory(uploadDir);
            const normalizedInputPath = fs.realpathSync(assertOwnedDataFilePath(inputPath));

            const uploadDirResolved = fs.realpathSync(managedUploadDir);
            const relativePath = path.relative(uploadDirResolved, normalizedInputPath);
            const inputIsOutsideUploadDirectory = relativePath === '..'
                || relativePath.startsWith(`..${path.sep}`)
                || path.isAbsolute(relativePath);

            if (inputIsOutsideUploadDirectory || relativePath === '') {
                throw new Forbidden('Access to files outside the upload directory is forbidden.');
            }
            return normalizedInputPath;
        }

        const uploadDirResolved = fs.realpathSync(uploadDir);
        let normalizedInputPath: string;

        try {
            normalizedInputPath = fs.realpathSync(path.resolve(inputPath));
        } catch {
            throw new BadRequest('Input file path is invalid or inaccessible.');
        }

        const relativePath = path.relative(uploadDirResolved, normalizedInputPath);
        const inputIsOutsideUploadDirectory = relativePath === '..'
            || relativePath.startsWith(`..${path.sep}`)
            || path.isAbsolute(relativePath);

        if (inputIsOutsideUploadDirectory || relativePath === '') {
            throw new Forbidden('Access to files outside the upload directory is forbidden.');
        }

        return normalizedInputPath;
    }

    protected validateOutput(outputPath: string): string {
        if (!outputPath) {
            throw new Error('Output path is required');
        }

        if (!isDesktopRuntime) {
            return outputPath;
        }

        const resolvedOutputPath = assertOwnedDataPath(outputPath);
        ensureOwnedDataDirectory(path.dirname(resolvedOutputPath));
        return assertOwnedDataFilePath(resolvedOutputPath, true);
    }
}
