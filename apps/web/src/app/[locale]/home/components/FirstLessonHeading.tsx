'use client';

import { useTranslations } from 'next-intl';

export default function FirstLessonHeading() {
    const t = useTranslations('home.firstLesson');

    return (
        <div className="flex flex-col items-center gap-4 pt-16 text-center md:pt-28">
            <h1 className="text-balance text-3xl font-semibold tracking-tight md:text-5xl">{t('title')}</h1>
            <p className="text-muted-foreground">{t('description')}</p>
        </div>
    );
}
