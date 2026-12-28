import { useCallback } from 'react';
import { useTranslations } from 'next-intl';
import { useLessonBoardOptional } from '../context/LessonBoardContext';
import { useTopicWorkspace } from '../context/TopicWorkspaceContext';
import { EnumLearningMaterial } from '../types/learningMaterial.type';
import {
    passageLabel,
    passageWords,
    pdfPassage,
    rangeFromSelection,
    selectedWords,
    startingRange,
    videoPassage,
    type LineRange,
} from '../utils/boardPassage.utils';
import type { BoardRequest } from '../utils/lessonBoard.store';

/**
 * "I'm stuck here" and "I'm stuck on this": pause the lesson, work out the passage, and open the board's first
 * screen. `null` when the setting is off, or the lesson is not a YouTube video or a PDF with text (F1).
 */
export function useStuck() {
    const t = useTranslations('lessonBoard');
    const board = useLessonBoardOptional();
    const { learningMaterial, pause, getCurrentPosition, pageNumber, pdfPageTexts } = useTopicWorkspace();
    const type = learningMaterial?.type;
    const isVideo = type === EnumLearningMaterial.youtube;
    const isPdf = type === EnumLearningMaterial.file;
    const store = board?.store;
    const transcript = board?.transcript;

    const openVideo = useCallback(
        (range: LineRange | null, at: number) => {
            const lines = transcript?.current ?? [];
            if (!store || !range || lines.length === 0) return;
            const request: BoardRequest = {
                passage: videoPassage(lines, range),
                label: passageLabel(lines, range),
                words: passageWords(lines, range),
                kind: 'auto',
                confusion: '',
                screenNote: '',
            };
            store.open(request, at);
        },
        [store, transcript],
    );

    /** The words of what the learner would send, for the limit of F4. */
    const pdfWords = useCallback(
        (selected: string | undefined) =>
            selectedWords(
                selected?.trim() ? selected : (pdfPageTexts.current.find((p) => p.page === pageNumber)?.text ?? ''),
            ),
        [pdfPageTexts, pageNumber],
    );

    const openPdf = useCallback(
        (selected: string | undefined) => {
            if (!store) return;
            const passage = pdfPassage(pageNumber, selected);
            const request: BoardRequest = {
                passage,
                label: t('pageLabel', { page: pageNumber }),
                words: pdfWords(selected),
                kind: 'auto',
                confusion: '',
                screenNote: '',
            };
            store.open(request, pageNumber);
        },
        [store, pageNumber, t, pdfWords],
    );

    if (!board || !(isVideo || isPdf)) return null;
    // F1: readable text. Until the first read answers, the button is offered; the screen says so if the lesson has none.
    if (board.state.load === 'ready' && !board.state.available) return null;

    return {
        /** The button under the video or above the PDF. */
        here() {
            if (isVideo) {
                pause();
                const at = getCurrentPosition() ?? 0;
                openVideo(startingRange(transcript?.current ?? [], at), at);
            } else {
                openPdf(undefined);
            }
        },
        /** The fourth action of the selection menu. `from` and `to` are the start times of the lines the selection touches. */
        onSelection(selectedText: string, from: number | null, to: number | null) {
            if (isVideo) {
                pause();
                const at = getCurrentPosition() ?? 0;
                openVideo(
                    rangeFromSelection(transcript?.current ?? [], from, to) ??
                        startingRange(transcript?.current ?? [], at),
                    at,
                );
            } else {
                openPdf(selectedText);
            }
        },
    };
}
