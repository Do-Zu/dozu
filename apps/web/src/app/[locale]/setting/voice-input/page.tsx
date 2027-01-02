'use client';

import { useTranslations } from 'next-intl';
import ReadingSettings from '@/components/reading-voice/ReadingSettings';
import VoiceSettings from '@/components/voice/VoiceSettings';
import { isWhiteboardExplainEnabled } from '@/lib/whiteboard-explain';

/** Voice input, as it was; with the "Why it works" trial on, the page is Voice: reading aloud, then voice input. */
const SettingVoiceInputPage = () => {
    const t = useTranslations('readingVoice.settings');
    if (!isWhiteboardExplainEnabled()) return <VoiceSettings />;
    return (
        <div className="flex flex-col gap-4 md:gap-6">
            <ReadingSettings />
            <VoiceSettings heading={t('inputHeading')} />
        </div>
    );
};

export default SettingVoiceInputPage;
