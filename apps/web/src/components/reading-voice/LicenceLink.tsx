import { useTranslations } from 'next-intl';
import { LICENCE_URL } from '@/lib/reading-voice/licence';

/** "Licence and rules of use": opens in the browser, as the other outside links of the app do (the Desktop App hands them to it). */
export default function LicenceLink() {
    const t = useTranslations('readingVoice.dialog');
    return (
        <a
            href={LICENCE_URL}
            target="_blank"
            rel="noreferrer"
            className="whitespace-nowrap rounded-sm text-blue-700 underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background dark:text-blue-400"
        >
            {t('licence')}
        </a>
    );
}
