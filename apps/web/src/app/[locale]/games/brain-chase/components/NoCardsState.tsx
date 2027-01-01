import { Button } from '@/components/ui/button';
import { useTranslations } from 'next-intl';

/** Shown instead of the game when the lesson has no cards to ask about. */
export default function NoCardsState({ onBack }: { onBack: () => void }) {
    const t = useTranslations('games.brainChase');

    return (
        <div className="flex h-full flex-col items-center justify-center bg-muted/20 px-4 text-center">
            <h2 className="mb-2 text-xl font-semibold">{t('emptyTitle')}</h2>
            <p className="mb-4 text-muted-foreground">{t('emptyMessage')}</p>
            <Button onClick={onBack}>{t('backToTopic')}</Button>
        </div>
    );
}
