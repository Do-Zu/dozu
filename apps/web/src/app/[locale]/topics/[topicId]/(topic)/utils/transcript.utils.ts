import { isNil } from '@/utils';
import { ITranscriptSegment } from '../types';

class TranscriptUtils {
    public formatTime(seconds: number): string {
        const hours = Math.floor(seconds / 3600);
        const minutes = Math.floor((seconds % 3600) / 60);
        const remainingSeconds = Math.floor(seconds % 60);
        const clock = `${String(minutes).padStart(2, '0')}:${String(remainingSeconds).padStart(2, '0')}`;
        return hours > 0 ? `${hours}:${clock}` : clock;
    }

    public validateTranscript(transcript: ITranscriptSegment[]) {
        return (
            Array.isArray(transcript) &&
            transcript.find(
                (segment) =>
                    isNil(segment.startTime) ||
                    typeof segment.startTime !== 'number' ||
                    isNil(segment.endTime) ||
                    typeof segment.endTime !== 'number' ||
                    isNil(segment.text) ||
                    typeof segment.text !== 'string',
            ) === undefined
        );
    }

    /**
     * Ranges of `text` that contain `query`, ignoring case and accents, as [start, end) offsets into `text`.
     */
    public findMatches(text: string, query: string): [number, number][] {
        const needle = this.fold(query.trim());
        if (!needle) return [];

        // Folding changes the length, so remember which part of `text` each folded unit came from.
        let folded = '';
        const starts: number[] = [];
        const ends: number[] = [];
        let offset = 0;
        for (const char of Array.from(text)) {
            const units = this.fold(char);
            const next = offset + char.length;
            // A combining mark on its own folds to nothing and belongs to the character before it.
            if (!units && ends.length) ends[ends.length - 1] = next;
            for (let i = 0; i < units.length; i++) {
                starts.push(offset);
                ends.push(next);
            }
            folded += units;
            offset = next;
        }

        const matches: [number, number][] = [];
        for (let at = folded.indexOf(needle); at !== -1; at = folded.indexOf(needle, at + needle.length)) {
            matches.push([starts[at], ends[at + needle.length - 1]]);
        }
        return matches;
    }

    public formatForCopy(transcript: ITranscriptSegment[]): string {
        return transcript.map((segment) => `[${this.formatTime(segment.startTime)}] ${segment.text}`).join('\n');
    }

    private fold(text: string): string {
        // Vietnamese "đ" is a letter of its own, so decomposing does not turn it into "d".
        return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/đ/g, 'd');
    }
}

export default new TranscriptUtils();
