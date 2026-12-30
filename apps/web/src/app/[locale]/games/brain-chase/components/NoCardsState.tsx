import { Button } from '@/components/ui/button';
import { useTranslations } from 'next-intl';

/** Shown instead of the game when the lesson has no cards to ask about. */
export default function NoCardsState({ onBack }: { onBack: () => void }) {
  const t = useTranslations('games.brainChase');

  return (
    <div className="flex flex-col items-center justify-center h-full bg-muted/20 px-4 text-center">
      <h2 className="text-xl font-semibold mb-2">{t('emptyTitle')}</h2>
      <p className="text-muted-foreground mb-4">{t('emptyMessage')}</p>
      <Button onClick={onBack}>{t('backToTopic')}</Button>
    </div>
  );
}
