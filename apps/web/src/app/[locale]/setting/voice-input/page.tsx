'use client';

import { useTranslations } from 'next-intl';
import VoiceSettings from '@/components/voice/VoiceSettings';
import { isLessonWhiteboardEnabled } from '@/lib/lesson-whiteboard';

/** The tab is shown only with the whiteboard on; someone who types the address is told so. */
const SettingVoiceInputPage = () => {
    const t = useTranslations('voiceInput');
    if (!isLessonWhiteboardEnabled()) return <p className="text-sm text-muted-foreground">{t('settings.off')}</p>;
    return <VoiceSettings />;
};

export default SettingVoiceInputPage;
