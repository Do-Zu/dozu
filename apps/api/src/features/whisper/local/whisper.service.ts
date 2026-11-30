import logger from '@/utils/logger';
import { UPLOADS_DIR_PATH, WHISPER_CLI_PATH, WHISPER_MODEL_PATH, WHISPER_OUTPUT_FILE_FORMAT } from './whisper.constant';
import { access } from 'fs/promises';
import { constants } from 'fs';
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'util';
import {
    assertOwnedDataFilePath,
    ensureOwnedDataDirectory,
    isDesktopRuntime,
} from '@/config/runtimePaths.config';

const execFileAsync = promisify(execFile);

class WhisperService {
    private isReady = false;

    public async runWhisperLocal(inputPath: string): Promise<string> {
        await this.ensureWhisperReady();

        const { inputPath: pathToRead, outputPath } = this.resolveInputPaths(inputPath);
        try {
            const args = this.getWhisperArguments(pathToRead);
            await this.executeWhisperCommand(args);
            return outputPath;
        } catch (err) {
            logger.error('Run whisper failed', err);
            throw new Error('Run whisper failed.');
        }
    }

    private async ensureWhisperReady() {
        if (this.isReady) return;

        const ok = await this.verifyWhisperPaths({
            cliPath: WHISPER_CLI_PATH,
            modelPath: WHISPER_MODEL_PATH,
        });

        if (!ok) {
            logger.error('Lacks whisper CLI or model to execute whisper command.');
            throw new Error('Whisper CLI or model not found.');
        }

        ensureOwnedDataDirectory(UPLOADS_DIR_PATH);
        this.isReady = true;
    }

    private resolveInputPaths(inputPath: string): { inputPath: string; outputPath: string } {
        const outputPath = inputPath + '.' + WHISPER_OUTPUT_FILE_FORMAT;
        if (!isDesktopRuntime) {
            return { inputPath, outputPath };
        }

        const uploadRoot = ensureOwnedDataDirectory(UPLOADS_DIR_PATH);
        const validatedInput = assertOwnedDataFilePath(inputPath);
        const canonicalInput = fs.realpathSync(validatedInput);
        const inputRelative = path.relative(uploadRoot, canonicalInput);
        if (
            inputRelative === '' ||
            inputRelative === '..' ||
            inputRelative.startsWith('..' + path.sep) ||
            path.isAbsolute(inputRelative)
        ) {
            throw new Error('Whisper input must be beneath the owned uploads directory');
        }

        const validatedOutput = assertOwnedDataFilePath(canonicalInput + '.' + WHISPER_OUTPUT_FILE_FORMAT, true);
        const outputRelative = path.relative(uploadRoot, validatedOutput);
        if (
            outputRelative === '' ||
            outputRelative === '..' ||
            outputRelative.startsWith('..' + path.sep) ||
            path.isAbsolute(outputRelative)
        ) {
            throw new Error('Whisper output must be beneath the owned uploads directory');
        }

        return { inputPath: canonicalInput, outputPath: validatedOutput };
    }

    private getWhisperArguments(inputPath: string): string[] {
        return [
            '-m',
            WHISPER_MODEL_PATH,
            '-f',
            inputPath,
            '-o' + WHISPER_OUTPUT_FILE_FORMAT,
            '-ng',
        ];
    }

    private async executeWhisperCommand(args: string[]) {
        await execFileAsync(WHISPER_CLI_PATH, args);
    }

    private async verifyWhisperPaths({ cliPath, modelPath }: { cliPath: string; modelPath: string }) {
        let ok: boolean = true;
        ok = (await this.checkFileExist(cliPath)) && (await this.checkFileExist(modelPath));

        return ok;
    }

    private async checkFileExist(path: string): Promise<boolean> {
        try {
            await access(path, constants.R_OK);
            return true;
        } catch {
            return false;
        }
    }
}

export default new WhisperService();
