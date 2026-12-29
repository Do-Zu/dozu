'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { isActiveRoute } from '@/components/side-bar/activeRoute';
import { isLessonWhiteboardEnabled } from '@/lib/lesson-whiteboard';
import { cn } from '@/lib/utils';
import { ROUTES } from '@/utils/constants/routes';

const SettingsTabs = () => {
    const pathname = usePathname();
    const t = useTranslations('settings');
    const tProviders = useTranslations('providers');

    const tabs = [
        { label: t('profile'), url: ROUTES.PROFILE },
        { label: t('schedule'), url: ROUTES.SETTING_SCHEDULE_SETUP },
        { label: tProviders('title'), url: ROUTES.SETTING_PROVIDERS },
        // voice input is part of the whiteboard, so it comes with that setting
        ...(isLessonWhiteboardEnabled() ? [{ label: t('voiceInput'), url: ROUTES.SETTING_VOICE_INPUT }] : []),
    ];

    return (
        <div className="flex flex-col gap-2 md:gap-3">
            <h1 className="text-[22px] font-semibold md:text-2xl">{t('title')}</h1>
            <nav aria-label={t('title')} className="flex gap-5 border-b md:gap-6">
                {tabs.map(({ label, url }) => {
                    const isCurrent = isActiveRoute(pathname, url);
                    return (
                        <Link
                            key={url}
                            href={url}
                            aria-current={isCurrent ? 'page' : undefined}
                            className={cn(
                                'flex h-10 items-center rounded-t-xl border-b-2 px-1 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring',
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
