import { useLocale, useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { daysFromToday } from '../../../utils/lessonToday.utils';
import QuizMessage from './QuizMessage';

interface IProps {
    nextReview: string | null;
    onPractice: () => void;
}

export default function QuizCaughtUp({ nextReview, onPractice }: IProps) {
    const t = useTranslations('quiz.play.caughtUp');
    const locale = useLocale();

    const nextReviewText = () => {
        if (!nextReview) return undefined;
        const date = new Date(nextReview);
        const days = daysFromToday(date, new Date());
        if (days <= 0) return t('today');
        if (days === 1) return t('tomorrow');
        return t('date', { date: new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long' }).format(date) });
    };

    return (
        <QuizMessage title={t('title')} description={nextReviewText()}>
            <Button variant="outline" className="h-11 px-[18px]" onClick={onPractice}>
                {t('practice')}
            </Button>
        </QuizMessage>
    );
}
