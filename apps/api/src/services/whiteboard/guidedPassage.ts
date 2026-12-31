import type { LessonUnit } from '@/services/chat/lessonSource';

/**
 * The lesson lines of a passage written the way the prompts show it: one `[label] text` line each, with a time
 * (`[03:10]`) for a video or a page (`[p. 12]`) for a PDF. For tests of the tutor, which have a passage and no lesson.
 */
export function unitsFromExcerpts(excerpts: string): LessonUnit[] {
    return excerpts.split('\n').flatMap((line): LessonUnit[] => {
        const pdf = /^\[p\.\s*(\d+)\]\s*(.*)$/.exec(line);
        if (pdf) return [{ page: Number(pdf[1]), text: pdf[2] }];
        const video = /^\[(?:(\d+):)?(\d+):(\d{2})\]\s*(.*)$/.exec(line);
        return video ? [{ start: Number(video[1] ?? 0) * 3600 + Number(video[2]) * 60 + Number(video[3]), text: video[4] }] : [];
    });
}
