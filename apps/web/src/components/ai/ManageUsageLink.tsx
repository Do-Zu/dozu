import { useTranslations } from 'next-intl';
import { ExternalLink } from 'lucide-react';

/** To the Provider's own usage page, which opens in the system browser. */
const ManageUsageLink = ({ href }: { href: string }) => {
    const t = useTranslations('providers');

    return (
        <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 underline">
            {t('card.manageUsage')}
            <ExternalLink className="size-3.5" aria-hidden="true" />
        </a>
    );
};

export default ManageUsageLink;
