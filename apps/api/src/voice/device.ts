/** What this computer has, for the confirmation before the download. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const GB = 1e9;
/** Added memory at the peak of one transcription, measured (docs/voice-input.md). Shown to the Learner. */
export const MEMORY_IN_USE_BYTES = 3 * GB;
export const SUGGESTED_MEMORY_BYTES = 8 * 2 ** 30;
/** An 8 GB computer reports a little less than 8 GB: what the hardware keeps for itself is not held against it. */
const WEAK_MEMORY_BYTES = 7.3 * 2 ** 30;
const WEAK_PROCESSORS = 4;
/** Room that must be free before voice input's download starts: about twice the model. */
export const REQUIRED_DISK_BYTES = 0.5 * GB;

export interface Device {
    totalMemoryBytes: number;
    freeDiskBytes: number;
    processors: number;
    enoughDisk: boolean;
    weak: boolean;
}

/** `requiredDiskBytes` is what the model being downloaded needs: each model says its own. */
export function judgeDevice(
    found: { totalMemoryBytes: number; freeDiskBytes: number; processors: number },
    requiredDiskBytes = REQUIRED_DISK_BYTES
): Device {
    return {
        ...found,
        enoughDisk: found.freeDiskBytes >= requiredDiskBytes,
        weak: found.totalMemoryBytes < WEAK_MEMORY_BYTES || found.processors < WEAK_PROCESSORS,
    };
}

/** Free space where `dir` is or will be: the nearest folder above it that exists is asked. */
async function freeDisk(dir: string): Promise<number> {
    for (let at = dir; ; at = path.dirname(at)) {
        try {
            const stat = await fs.promises.statfs(at);
            return stat.bavail * stat.bsize;
        } catch (error) {
            if (path.dirname(at) === at) throw error;
        }
    }
}

export async function readDevice(dir: string, requiredDiskBytes = REQUIRED_DISK_BYTES): Promise<Device> {
    return judgeDevice(
        {
            totalMemoryBytes: os.totalmem(),
            freeDiskBytes: await freeDisk(dir),
            processors: os.availableParallelism(),
        },
        requiredDiskBytes
    );
}
