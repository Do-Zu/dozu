'use client';

import { useLocale, useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Progress } from '@/components/ui/progress';
import Spinner from '@/components/ui/spinner';
import { percentOf } from '@/lib/reading-voice/readingVoice.store';
import { Actions, Row } from '@/components/voice/VoiceModelDialog';
import { diskSize, megabytes, memorySize } from '@/components/voice/format';
import LicenceLink from './LicenceLink';
import VoiceChooser from './VoiceChooser';
import type { ReadingModel } from './useReadingModel';

/** Whether Windows has a voice for each language: what is read without the Dozu voice. */
export type WindowsVoices = Record<'en' | 'vi', boolean>;

/**
 * Every popup of the reading voice: the confirmation (with its two warnings), the download and its failure, choosing a voice, and
 * deleting it. "Keep watching" closes the popup and the download goes on; the explanation waits while a popup is open.
 */
export default function ReadingVoiceDialog({ model, windows }: { model: ReadingModel; windows: WindowsVoices }) {
    const t = useTranslations('readingVoice');
    const tLanguage = useTranslations('whiteboard.player.voiceLanguage');
    const locale = useLocale();
    const { state, store } = model;
    const { dialog, status, busy } = state;
    if (!dialog || !status) return null;
    const { model: info, device } = status;
    const size = megabytes(info.downloadBytes);
    const done = megabytes(status.receivedBytes);

    let title = '';
    let body: React.ReactNode = null;

    if (dialog === 'confirm') {
        const enough = { good: true, label: t('dialog.enough') };
        const below = { good: false, label: t('dialog.belowSuggested') };
        title = t('dialog.title');
        body = (
            <>
                <DialogDescription>{t('dialog.body')}</DialogDescription>
                <div>
                    <Row label={t('dialog.voice')} value={info.name} />
                    <Row label={t('dialog.languages')} value={t('dialog.languagesValue')} />
                    <Row label={t('dialog.downloadSize')} value={t('dialog.about', { size })} />
                    <Row label={t('dialog.memoryInUse')} value={t('dialog.about', { size: megabytes(info.memoryBytes) })} />
                </div>
                <div>
                    <p className="pb-1 text-sm-compact font-semibold">{t('dialog.thisComputer')}</p>
                    <Row label={t('dialog.memory')} value={memorySize(device.totalMemoryBytes, locale)} ok={device.weak && device.processors >= 4 ? below : enough} />
                    <Row label={t('dialog.disk')} value={t('dialog.free', { size: diskSize(device.freeDiskBytes, locale) })} ok={device.enoughDisk ? enough : below} />
                    <Row label={t('dialog.processor')} value={t('dialog.processors', { count: device.processors })} ok={device.processors >= 4 ? enough : below} />
                </div>
                {!device.enoughDisk && (
                    <p role="alert" className="rounded-xl bg-warning-soft px-3 py-2 text-sm text-warning-soft-foreground">
                        {t('dialog.noSpace', { needed: megabytes(info.requiredDiskBytes), more: megabytes(info.requiredDiskBytes - device.freeDiskBytes) })}
                    </p>
                )}
                {device.enoughDisk && device.weak && <p className="rounded-xl bg-warning-soft px-3 py-2 text-sm text-warning-soft-foreground">{t('dialog.weak')}</p>}
                <div className="flex flex-col gap-0.5 text-sm-compact text-muted-foreground">
                    <p>{t('dialog.privacy')}</p>
                    <p>
                        <LicenceLink />
                    </p>
                </div>
                <Actions>
                    <Button type="button" variant="ghost" onClick={() => store.close()}>
                        {t('dialog.notNow')}
                    </Button>
                    {!device.enoughDisk && (
                        <Button type="button" variant="outline" disabled={busy} onClick={() => void store.open()}>
                            {t('dialog.checkAgain')}
                        </Button>
                    )}
                    <Button type="button" disabled={busy || !device.enoughDisk} onClick={() => void store.download()}>
                        {device.enoughDisk && device.weak ? t('dialog.downloadAnyway') : t('dialog.download')}
                    </Button>
                </Actions>
            </>
        );
    } else if (dialog === 'downloading') {
        const percent = percentOf(status);
        title = t('downloading.title');
        body = (
            <>
                <div className="space-y-2">
                    <Progress value={percent} aria-label={title} />
                    <p className="flex justify-between text-sm tabular-nums">
                        <span>{t('downloading.progress', { done, total: size })}</span>
                        <span>{percent}%</span>
                    </p>
                </div>
                <DialogDescription>{t('downloading.meanwhile')}</DialogDescription>
                <Actions>
                    <Button type="button" variant="ghost" disabled={busy} onClick={() => void store.cancelDownload()}>
                        {t('downloading.cancel')}
                    </Button>
                    <Button type="button" onClick={() => store.close()}>
                        {t('downloading.keepWatching')}
                    </Button>
                </Actions>
            </>
        );
    } else if (dialog === 'failed') {
        const why = status.error ?? 'failed';
        title = t('failed.title');
        body = (
            <>
                <DialogDescription>{t(`failed.${why}`, { done })}</DialogDescription>
                <p className="text-sm text-muted-foreground">{t(`failed.${why}Help`)}</p>
                <Actions>
                    <Button type="button" variant="ghost" onClick={() => store.close()}>
                        {t('dialog.notNow')}
                    </Button>
                    <Button type="button" disabled={busy} onClick={() => void store.download()}>
                        {t('failed.retry')}
                    </Button>
                </Actions>
            </>
        );
    } else if (dialog === 'ready') {
        const speed = status.speed;
        title = t('ready.title');
        body = (
            <>
                <DialogDescription id="reading-voice-who">{t('ready.choose')}</DialogDescription>
                <VoiceChooser variant="list" labelledBy="reading-voice-who" />
                {speed ? (
                    <p className="text-sm">{t('ready.speed', { count: Math.max(1, Math.round(speed.seconds)), rating: t(`ready.${speed.rating}`) })}</p>
                ) : state.testing ? (
                    <p className="flex items-center gap-2 text-sm text-muted-foreground">
                        <Spinner aria-hidden className="size-4" />
                        {t('ready.testing')}
                    </p>
                ) : (
                    <p className="text-sm text-muted-foreground">{t('ready.noTime')}</p>
                )}
                <Actions>
                    <Button type="button" onClick={() => store.close()}>
                        {t('ready.done')}
                    </Button>
                </Actions>
            </>
        );
    } else {
        const language = (l: 'en' | 'vi') => tLanguage(l);
        const sentence = (l: 'en' | 'vi', first: boolean) => {
            const name = language(l);
            return t(windows[l] ? 'delete.windows' : 'delete.captions', { language: first ? name.charAt(0).toUpperCase() + name.slice(1) : name });
        };
        title = t('delete.title');
        body = (
            <>
                <DialogDescription>{t('delete.frees', { size, first: sentence('en', true), second: sentence('vi', false) })}</DialogDescription>
                <Actions>
                    <Button type="button" variant="ghost" onClick={() => store.close()}>
                        {t('delete.keep')}
                    </Button>
                    {/* the stock red is too pale for white text: this one reaches 4.5:1 in both themes */}
                    <Button
                        type="button"
                        disabled={busy}
                        className="bg-red-700 text-white hover:bg-red-800 dark:bg-red-900 dark:text-slate-50 dark:hover:bg-red-800"
                        onClick={() => void store.remove()}
                    >
                        {t('delete.confirm')}
                    </Button>
                </Actions>
            </>
        );
    }

    return (
        // a download that is running goes on when its popup is closed ("Keep watching"): closing it is never a cancel
        <Dialog open onOpenChange={(open) => !open && store.close()}>
            {/* the designs have no corner cross: each popup has its own way out */}
            <DialogContent
                className="max-h-[90dvh] max-w-[520px] overflow-y-auto rounded-2xl [&>button.absolute]:hidden"
                // the button that opened it may have been swapped for another while the explanation was paused: focus goes to the one that took its place
                onCloseAutoFocus={() =>
                    requestAnimationFrame(() => {
                        if (document.activeElement === document.body) document.querySelector<HTMLElement>('[data-testid="player-get-voice"], [data-testid="player-voice"]')?.focus();
                    })
                }
            >
                <DialogTitle className="text-lg">{title}</DialogTitle>
                {body}
                {state.unreachable && (
                    <p role="alert" className="text-sm text-destructive-text">
                        {t('unreachable')}
                    </p>
                )}
            </DialogContent>
        </Dialog>
    );
}
