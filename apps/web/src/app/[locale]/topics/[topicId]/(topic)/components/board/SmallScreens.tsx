'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import Spinner from '@/components/ui/spinner';
import { ROUTES } from '@/utils/constants/routes';
import { useLessonBoard } from '../../context/LessonBoardContext';
import { pdfPages, storedVideoLabel } from '../../utils/boardPassage.utils';

/** The board is being made: one request to the provider, which Cancel stops. */
export function MakingScreen() {
    const t = useTranslations('lessonBoard.making');
    const { state, store } = useLessonBoard();
    return (
        <div className="flex flex-col items-start gap-4" role="status" aria-live="polite">
            <h2 className="text-xl font-semibold">{t('title')}</h2>
            <p className="flex items-center gap-2.5 text-md text-muted-foreground">
                <Spinner aria-hidden className="size-5" />
                {t('body', { label: state.request?.label ?? '' })}
            </p>
            <div className="flex flex-wrap gap-2.5">
                <Button type="button" variant="outline" className="h-11 px-5" onClick={() => store.cancel()}>
                    {t('cancel')}
                </Button>
                <Button type="button" variant="ghost" className="h-11 px-5" onClick={() => store.chatInstead()}>
                    {t('chatInstead')}
                </Button>
            </div>
        </div>
    );
}

/** No provider is set up: the way to connect one, with the place in the lesson kept. */
export function NoProviderScreen() {
    const t = useTranslations('lessonBoard.noProvider');
    const router = useRouter();
    const { store } = useLessonBoard();
    return (
        <div className="flex flex-col items-start gap-4">
            <h2 className="text-xl font-semibold">{t('title')}</h2>
            <p className="text-md text-muted-foreground">{t('body')}</p>
            <div className="flex flex-wrap gap-2.5">
                <Button type="button" className="h-11 px-5" onClick={() => router.push(ROUTES.SETTING_PROVIDERS)}>
                    {t('connect')}
                </Button>
                <Button type="button" variant="outline" className="h-11 px-5" onClick={() => void store.close()}>
                    {t('notNow')}
                </Button>
            </div>
        </div>
    );
}

/** F7: the passage may depend on the screen. One line about it, or the words only. */
export function ScreenNoteScreen() {
    const t = useTranslations('lessonBoard.screen');
    const { store } = useLessonBoard();
    const [note, setNote] = useState('');
    return (
        <div className="flex flex-col items-start gap-4">
            <h2 className="text-xl font-semibold">{t('title')}</h2>
            <p className="text-md text-muted-foreground">{t('body')}</p>
            <form
                className="flex w-full flex-col gap-3"
                onSubmit={(event) => {
                    event.preventDefault();
                    if (note.trim()) void store.answerScreen(note);
                }}
            >
                <Input
                    value={note}
                    maxLength={300}
                    placeholder={t('placeholder')}
                    aria-label={t('title')}
                    className="h-12"
                    onChange={(event) => setNote(event.target.value)}
                />
                <div className="flex flex-wrap gap-2.5">
                    <Button type="submit" className="h-11 px-5" disabled={!note.trim()}>
                        {t('make')}
                    </Button>
                    <Button
                        type="button"
                        variant="outline"
                        className="h-11 px-5"
                        onClick={() => void store.answerScreen('')}
                    >
                        {t('wordsOnly')}
                    </Button>
                </div>
            </form>
        </div>
    );
}

/** F8: starting a new board while one is unfinished. */
export function ExistsScreen() {
    const t = useTranslations('lessonBoard.exists');
    const tPage = useTranslations('lessonBoard');
    const { state, store, transcript } = useLessonBoard();
    const passage = state.existing?.passage;
    const label = !passage
        ? ''
        : passage.kind === 'pdf'
          ? pdfPages(passage).to > passage.page
              ? tPage('pagesLabel', pdfPages(passage))
              : tPage('pageLabel', { page: passage.page })
          : storedVideoLabel(transcript.current, passage, (from, to) => tPage('timesLabel', { from, to }));
    return (
        <div className="flex flex-col items-start gap-4">
            <h2 className="text-xl font-semibold">{t('title')}</h2>
            <p className="text-md text-muted-foreground">{t('body', { label })}</p>
            <div className="flex flex-wrap gap-2.5">
                <Button type="button" className="h-11 px-5" onClick={() => store.openExisting()}>
                    {t('open')}
                </Button>
                <Button type="button" variant="outline" className="h-11 px-5" onClick={() => store.startNew()}>
                    {t('startNew')}
                </Button>
                <Button type="button" variant="ghost" className="h-11 px-5" onClick={() => void store.close()}>
                    {t('cancel')}
                </Button>
            </div>
        </div>
    );
}
