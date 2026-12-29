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
    pdfSelectionPassage,
    selectedWords,
    startingRange,
    videoPassage,
    type LineRange,
    type PagePiece,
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
                label: passageLabel(lines, range, (from, to) => t('timesLabel', { from, to })),
                words: passageWords(lines, range),
                kind: 'auto',
                confusion: '',
                screenNote: '',
            };
            store.open(request, at);
        },
        [store, transcript, t],
    );

    const openPdf = useCallback(
        (selected: string | undefined, pieces: PagePiece[] = []) => {
            if (!store) return;
            let request: BoardRequest;
            if (selected?.trim()) {
                // a selection belongs to the page it starts on, not the page the viewer counts as current
                const picked = pdfSelectionPassage(pieces, pageNumber, selected);
                request = {
                    passage: picked.passage,
                    label:
                        picked.lastPage > picked.firstPage
                            ? t('pagesLabel', { from: picked.firstPage, to: picked.lastPage })
                            : t('pageLabel', { page: picked.firstPage }),
                    words: picked.words,
                    kind: 'auto',
                    confusion: '',
                    screenNote: '',
                };
                store.open(request, picked.firstPage);
                return;
            }
            // F3: nothing selected is the current page
            request = {
                passage: pdfPassage(pageNumber, undefined),
                label: t('pageLabel', { page: pageNumber }),
                words: selectedWords(pdfPageTexts.current.find((p) => p.page === pageNumber)?.text ?? ''),
                kind: 'auto',
                confusion: '',
                screenNote: '',
            };
            store.open(request, pageNumber);
        },
        [store, pageNumber, t, pdfPageTexts],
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
        onSelection(selectedText: string, from: number | null, to: number | null, pieces: PagePiece[] = []) {
            if (isVideo) {
                pause();
                const at = getCurrentPosition() ?? 0;
                openVideo(
                    rangeFromSelection(transcript?.current ?? [], from, to) ??
                        startingRange(transcript?.current ?? [], at),
                    at,
                );
            } else {
                openPdf(selectedText, pieces);
            }
        },
    };
}
