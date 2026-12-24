'use client';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Clock, CheckCircle2 } from 'lucide-react';
import clsx from 'clsx';
import { useTranslations } from 'next-intl';

interface QuizCardProps {
    quizId: number;
    correctAnswersCount: number;
    questionsCount: number;
    timeReviewed: string;
    quizTitle?: string;
    onClick?: () => void;
}

export default function QuizCard({
    quizId,
    correctAnswersCount,
    questionsCount,
    timeReviewed,
    quizTitle,
    onClick,
}: QuizCardProps) {
    const t = useTranslations('quiz');
    const percent = Math.round((correctAnswersCount / (questionsCount || 1)) * 100);

    // Define color tone for score + performance label
    let performance = {
        label: t('history.card.keepGoing'),
        badge: 'bg-destructive-soft text-destructive-soft-foreground',
        scoreColor: 'text-destructive-text',
    };

    if (percent >= 90)
        performance = {
            label: t('history.card.excellent'),
            badge: 'bg-success-soft text-success-soft-foreground',
            scoreColor: 'text-success-text',
        };
    else if (percent >= 70)
        performance = {
            label: t('history.card.good'),
            badge: 'bg-info-soft text-info-soft-foreground',
            scoreColor: 'text-link',
        };
    else if (percent >= 50)
        performance = {
            label: t('history.card.canImprove'),
            badge: 'bg-warning-soft text-warning-soft-foreground',
            scoreColor: 'text-warning-text',
        };

    const reviewed = new Date(timeReviewed).toLocaleString('vi-VN', {
        hour12: false,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
    });

    return (
        <Card
            onClick={onClick}
            className="
        cursor-pointer rounded-xl border border-border
        hover:shadow-lg hover:border-primary/70
        transition-all duration-200 bg-muted/40
      "
        >
            <CardHeader className="pb-2">
                <div className="flex justify-between items-start">
                    <CardTitle className="text-base md:text-lg font-semibold text-foreground line-clamp-2">
                        {quizTitle || t('common.quizNumber', { id: quizId })}
                    </CardTitle>

                    <span className={clsx('px-2 py-1 rounded-full text-xs font-medium', performance.badge)}>
                        {performance.label}
                    </span>
                </div>
            </CardHeader>

            <CardContent className="text-sm text-muted-foreground space-y-2">
                {/* Stats row */}
                <div className="flex items-center justify-between">
                    <p className="flex items-center gap-1 text-foreground">
                        <CheckCircle2 className="h-4 w-4 text-primary" />
                        {t('history.card.correct', { correct: correctAnswersCount, total: questionsCount })}
                    </p>

                    <span className={clsx('px-2 py-0.5 rounded-md text-sm font-bold', performance.scoreColor)}>
                        {t('history.card.score', { percent })}
                    </span>
                </div>

                <div className="flex items-center gap-1 text-xs opacity-75">
                    <Clock className="h-3.5 w-3.5" />
                    {t('history.card.reviewedOn', { time: reviewed })}
                </div>
            </CardContent>
        </Card>
    );
}
