'use client';

import { Check, TriangleAlert } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Progress } from '@/components/ui/progress';
import Spinner from '@/components/ui/spinner';
import { diskSize, megabytes, memorySize, roundGigabytes } from './format';
import type { VoiceModel } from './useVoice';

export const Row = ({ label, value, ok }: { label: string; value: string; ok?: { good: boolean; label: string } }) => (
    <div className="flex justify-between gap-4 border-t py-1.5 text-sm">
        <span className="text-muted-foreground">{label}</span>
        <span className="flex items-center gap-2 text-right font-medium">
            {value}
            {ok &&
                (ok.good ? (
                    <Check aria-label={ok.label} className="size-4 text-success-soft-foreground" />
                ) : (
                    <TriangleAlert aria-label={ok.label} className="size-4 text-warning-soft-foreground" />
                ))}
        </span>
    </div>
);

export const Actions = ({ children }: { children: React.ReactNode }) => (
    <div className="flex flex-wrap justify-end gap-2">{children}</div>
);

/**
 * Every popup of the voice model: the confirmation, the download and its failure, the speed test, and deleting it.
 * `onStart` is given where a recording can follow ("Start speaking"); Settings has none.
 */
export default function VoiceModelDialog({ voice, onStart }: { voice: VoiceModel; onStart?: () => void }) {
    const t = useTranslations('voiceInput');
    const locale = useLocale();
    const { state, store } = voice;
    const { dialog, status, busy } = state;
    if (!dialog || !status) return null;
    const { model, device } = status;
    const size = megabytes(model.downloadBytes);
    const done = megabytes(status.receivedBytes);

    let title = '';
    let body: React.ReactNode = null;

    if (dialog === 'confirm') {
        const needed = megabytes(model.requiredDiskBytes);
        const enough = { good: true, label: t('dialog.enough') };
        const below = { good: false, label: t('dialog.belowSuggested') };
        title = t('dialog.title');
        body = (
            <>
                <DialogDescription>{t('dialog.body')}</DialogDescription>
                <div>
                    <Row label={t('dialog.model')} value={model.name} />
                    <Row label={t('dialog.downloadSize')} value={t('dialog.about', { size })} />
                    <Row
                        label={t('dialog.memoryInUse')}
                        value={t('dialog.about', { size: roundGigabytes(model.memoryBytes) })}
                    />
                    <Row label={t('dialog.suggestedMemory')} value={memorySize(model.suggestedMemoryBytes, locale)} />
                </div>
                <div>
                    <p className="pb-1 text-sm-compact font-semibold">{t('dialog.thisComputer')}</p>
                    <Row
                        label={t('dialog.memory')}
                        value={memorySize(device.totalMemoryBytes, locale)}
                        // the Local Service judges the whole computer; the icon says which part fell short
                        ok={device.weak && device.processors >= 4 ? below : enough}
                    />
                    <Row
                        label={t('dialog.disk')}
                        value={t('dialog.free', { size: diskSize(device.freeDiskBytes, locale) })}
                        ok={device.enoughDisk ? enough : below}
                    />
                    <Row
                        label={t('dialog.processor')}
                        value={t('dialog.processors', { count: device.processors })}
                        ok={device.processors >= 4 ? enough : below}
                    />
                </div>
                {!device.enoughDisk && (
                    <p role="alert" className="rounded-xl bg-warning-soft px-3 py-2 text-sm text-warning-soft-foreground">
                        {t('dialog.noSpace', {
                            needed,
                            more: megabytes(model.requiredDiskBytes - device.freeDiskBytes),
                        })}
                    </p>
                )}
                {device.enoughDisk && device.weak && (
                    <p className="rounded-xl bg-warning-soft px-3 py-2 text-sm text-warning-soft-foreground">
                        {t('dialog.weak')}
                    </p>
                )}
                <p className="text-sm-compact text-muted-foreground">{t('dialog.privacy')}</p>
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
        const percent = Math.min(100, Math.floor((status.receivedBytes / model.downloadBytes) * 100));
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
                <DialogDescription>{t('downloading.note')}</DialogDescription>
                <Actions>
                    <Button type="button" variant="outline" disabled={busy} onClick={() => void store.cancelDownload()}>
                        {t('cancel')}
                    </Button>
                </Actions>
            </>
        );
    } else if (dialog === 'failed') {
        const why = status.error ?? 'failed';
        title = t('downloadFailed.title');
        body = (
            <>
                <DialogDescription>{t(`downloadFailed.${why}`, { done })}</DialogDescription>
                <p className="text-sm text-muted-foreground">{t(`downloadFailed.${why}Help`)}</p>
                <Actions>
                    <Button type="button" variant="ghost" onClick={() => store.close()}>
                        {t('dialog.notNow')}
                    </Button>
                    <Button type="button" disabled={busy} onClick={() => void store.download()}>
                        {t('tryAgain')}
                    </Button>
                </Actions>
            </>
        );
    } else if (dialog === 'testing') {
        title = t('testing.title');
        body = (
            <DialogDescription className="flex items-center gap-2">
                <Spinner aria-hidden className="size-4" />
                {t('testing.body')}
            </DialogDescription>
        );
    } else if (dialog === 'ready') {
        const speed = status.speed;
        title = t('ready.title');
        body = (
            <>
                <DialogDescription>{t('ready.body')}</DialogDescription>
                {speed ? (
                    <>
                        <div>
                            <Row label={t('ready.clip')} value={t('ready.clipValue')} />
                            <Row
                                label={t('ready.took')}
                                value={t('ready.seconds', { count: Math.max(1, Math.round(speed.seconds)) })}
                            />
                            <Row label={t('ready.speed')} value={t(`ready.${speed.rating}`)} />
                        </div>
                        <p className="text-sm-compact text-muted-foreground">{t('ready.note')}</p>
                    </>
                ) : (
                    <p className="text-sm text-muted-foreground">{t('ready.noTime')}</p>
                )}
                <Actions>
                    <Button type="button" variant={onStart ? 'ghost' : 'default'} onClick={() => store.close()}>
                        {t('ready.done')}
                    </Button>
                    {onStart && (
                        <Button
                            type="button"
                            onClick={() => {
                                store.close();
                                onStart();
                            }}
                        >
                            {t('ready.start')}
                        </Button>
                    )}
                </Actions>
            </>
        );
    } else {
        title = t('delete.title');
        body = (
            <>
                <DialogDescription>{t('delete.body', { size })}</DialogDescription>
                <Actions>
                    <Button type="button" variant="ghost" onClick={() => store.close()}>
                        {t('delete.keep')}
                    </Button>
                    <Button type="button" variant="destructive" disabled={busy} onClick={() => void store.remove()}>
                        {t('delete.confirm')}
                    </Button>
                </Actions>
            </>
        );
    }

    return (
        // closing a running download does nothing (the store): it can be cancelled, not hidden
        <Dialog open onOpenChange={(open) => !open && store.close()}>
            {/* the designs have no corner cross: each popup has its own way out */}
            <DialogContent className="max-h-[90dvh] max-w-[520px] overflow-y-auto rounded-2xl [&>button.absolute]:hidden">
                <DialogTitle className="text-lg">{title}</DialogTitle>
                {body}
                {state.unreachable && (
                    <p role="alert" className="text-sm text-destructive">
                        {t('unreachable')}
                    </p>
                )}
            </DialogContent>
        </Dialog>
    );
}
