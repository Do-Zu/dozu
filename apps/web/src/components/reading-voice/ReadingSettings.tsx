'use client';

import { Trash2, Volume2, VolumeX } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { percentOf } from '@/lib/reading-voice/readingVoice.store';
import { megabytes } from '@/components/voice/format';
import LicenceLink from './LicenceLink';
import ReadingVoiceDialog from './ReadingVoiceDialog';
import VoiceChooser from './VoiceChooser';
import { useChosenVoice, useReadingModel } from './useReadingModel';
import { useWindowsVoices } from './useWindowsVoices';

/** Settings > Voice, the first section: which voice reads each language, and the Dozu voice on this computer. */
export default function ReadingSettings() {
    const t = useTranslations('readingVoice');
    const tVoices = useTranslations('readingVoice.voices');
    const tLanguage = useTranslations('whiteboard.player.voiceLanguage');
    const model = useReadingModel();
    const windows = useWindowsVoices();
    const chosen = useChosenVoice();
    const { state, store } = model;
    const { status, busy } = state;

    const installed = status?.state === 'installed';
    const rows = (['vi', 'en'] as const).map((language) => {
        const windowsVoice = windows[language].status === 'ready' ? windows[language].voice.name.split(' - ')[0] : null;
        const text = installed ? t('settings.dozuVoice', { name: tVoices(chosen) }) : windowsVoice ? t('settings.windowsVoice', { name: windowsVoice }) : t('settings.none');
        const sound = installed || !!windowsVoice;
        const name = tLanguage(language);
        return { language, label: name.charAt(0).toUpperCase() + name.slice(1), text, sound };
    });

    const line = !status
        ? ''
        : installed
          ? [t('settings.installed', { size: megabytes(status.model.downloadBytes) }), status.speed ? t('settings.speed', { count: Math.max(1, Math.round(status.speed.seconds)) }) : ''].filter(Boolean).join(' ')
          : status.state === 'downloading'
            ? t('settings.downloading', { percent: percentOf(status) })
            : t('settings.missing', { size: megabytes(status.model.downloadBytes) });

    return (
        <section className="flex flex-col gap-3">
            <div className="flex flex-col gap-1">
                <h2 className="text-base font-semibold">{t('settings.aloud')}</h2>
                <p className="text-sm text-muted-foreground">{t('settings.intro')}</p>
            </div>

            <ul className="rounded-2xl border">
                {rows.map((row, i) => (
                    <li key={row.language} className={cn('flex flex-col items-start justify-between gap-1 px-4 py-3.5 text-sm md:flex-row md:items-center md:gap-4', i > 0 && 'border-t')}>
                        <span className="font-medium">{row.label}</span>
                        <span className={cn('flex items-center gap-2', !row.sound && 'text-muted-foreground')}>
                            {row.sound ? <Volume2 aria-hidden className="size-4 shrink-0" /> : <VolumeX aria-hidden className="size-4 shrink-0" />}
                            {row.text}
                        </span>
                    </li>
                ))}
            </ul>

            <div className="flex flex-col gap-4 rounded-2xl border p-4">
                <div className="flex flex-col items-start justify-between gap-3 md:flex-row md:items-center">
                    <div className="min-w-0 md:flex-1">
                        <h3 className="text-base font-medium">{t('settings.dozu')}</h3>
                        {status ? <p className="text-sm text-muted-foreground">{line}</p> : state.unreachable ? <p role="alert" className="text-sm text-destructive-text">{t('settings.unreachable')}</p> : null}
                    </div>
                    {status && (
                        <div className="flex shrink-0 flex-wrap gap-2">
                            {installed ? (
                                <>
                                    <Button type="button" variant="outline" disabled={busy || state.testing} onClick={() => void store.testSpeed()}>
                                        {t('settings.testSpeed')}
                                    </Button>
                                    <Button type="button" variant="ghost" disabled={busy} onClick={() => store.askDelete()}>
                                        <Trash2 aria-hidden />
                                        {t('settings.delete')}
                                    </Button>
                                </>
                            ) : (
                                <Button type="button" disabled={busy} onClick={() => void store.open()}>
                                    {t('settings.download')}
                                </Button>
                            )}
                        </div>
                    )}
                </div>
                {installed && <VoiceChooser variant="grid" label={tVoices('label')} />}
            </div>

            {!installed && <p className="text-sm text-muted-foreground">{t('settings.windows')}</p>}
            <p className="text-sm text-muted-foreground">
                {t('dialog.privacy')} <LicenceLink />
            </p>
            <ReadingVoiceDialog
                model={model}
                windows={{ en: windows.en.status === 'ready', vi: windows.vi.status === 'ready' }}
            />
        </section>
    );
}
