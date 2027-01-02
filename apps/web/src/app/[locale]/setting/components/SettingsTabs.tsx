'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { isActiveRoute } from '@/components/side-bar/activeRoute';
import { cn } from '@/lib/utils';
import { isWhiteboardExplainEnabled } from '@/lib/whiteboard-explain';
import { ROUTES } from '@/utils/constants/routes';

const SettingsTabs = () => {
    const pathname = usePathname();
    const t = useTranslations('settings');
    const tProviders = useTranslations('providers');
    const tReading = useTranslations('readingVoice.settings');

    const tabs = [
        { label: t('profile'), url: ROUTES.PROFILE },
        { label: t('schedule'), url: ROUTES.SETTING_SCHEDULE_SETUP },
        { label: tProviders('title'), url: ROUTES.SETTING_PROVIDERS },
        // with the trial on the page has the reading voice as well, and is called Voice
        { label: isWhiteboardExplainEnabled() ? tReading('tab') : t('voiceInput'), url: ROUTES.SETTING_VOICE_INPUT },
    ];

    return (
        <div className="flex flex-col gap-2 md:gap-3">
            <h1 className="text-[22px] font-semibold md:text-2xl">{t('title')}</h1>
            <nav aria-label={t('title')} className="flex gap-5 overflow-x-auto border-b md:gap-6">
                {tabs.map(({ label, url }) => {
                    const isCurrent = isActiveRoute(pathname, url);
                    return (
                        <Link
                            key={url}
                            href={url}
                            aria-current={isCurrent ? 'page' : undefined}
                            className={cn(
                                // a tab keeps its words on one line: at a narrow width the row scrolls, the page does not
                                'flex h-10 shrink-0 items-center whitespace-nowrap rounded-t-xl border-b-2 px-1 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                isCurrent
                                    ? 'border-foreground font-semibold text-foreground'
                                    : 'border-transparent font-medium text-muted-foreground hover:text-foreground',
                            )}
                        >
                            {label}
                        </Link>
                    );
                })}
            </nav>
        </div>
    );
};

export default SettingsTabs;
