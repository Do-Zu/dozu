'use client';

import { useEffect } from 'react';
import { Trash2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import VoiceModelDialog from './VoiceModelDialog';
import { megabytes } from './format';
import { useVoiceModel } from './useVoice';

/** Settings > Voice input: the model on this computer, its speed, and deleting it. `heading` replaces the title where the page has other voice settings above. */
export default function VoiceSettings({ heading }: { heading?: string } = {}) {
    const t = useTranslations('voiceInput');
    const voice = useVoiceModel();
    const { state, store } = voice;
    const { status, busy, unreachable } = state;

    useEffect(() => {
        void store.refresh();
    }, [store]);

    if (!status) {
        if (!unreachable) return <Skeleton className="h-32 w-full rounded-2xl" />;
        return (
            <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl border p-4 text-sm">
                <p>{t('settings.unreachable')}</p>
                <Button type="button" variant="outline" onClick={() => void store.refresh()}>
                    {t('tryAgain')}
                </Button>
            </div>
        );
    }

    const installed = status.state === 'installed';
    const size = megabytes(status.model.downloadBytes);
    const line = installed
        ? [
              t('settings.installed', { size }),
              status.speed ? t('settings.speed', { count: Math.max(1, Math.round(status.speed.seconds)) }) : '',
          ].join(' ')
        : status.state === 'downloading'
          ? t('settings.downloading')
          : t('settings.notDownloaded', { size });

    return (
        <section className="flex flex-col gap-3">
            <h2 className="text-base font-semibold">{heading ?? t('settings.heading')}</h2>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border p-4">
                <div className="min-w-0">
                    <p className="font-medium">{status.model.name}</p>
                    <p className="text-sm text-muted-foreground">{line}</p>
                </div>
                <div className="flex gap-2">
                    {installed ? (
                        <>
                            <Button type="button" variant="outline" disabled={busy} onClick={() => void store.testSpeed()}>
                                {t('settings.testSpeed')}
                            </Button>
                            <Button type="button" variant="ghost" className="gap-2" disabled={busy} onClick={() => store.askDelete()}>
                                <Trash2 aria-hidden className="size-4" />
                                {t('settings.delete')}
                            </Button>
                        </>
                    ) : (
                        <Button type="button" disabled={busy} onClick={() => void store.open()}>
                            {t('settings.download')}
                        </Button>
                    )}
                </div>
            </div>
            <p className="text-sm text-muted-foreground">{t('settings.privacy')}</p>
            <VoiceModelDialog voice={voice} />
        </section>
    );
}
