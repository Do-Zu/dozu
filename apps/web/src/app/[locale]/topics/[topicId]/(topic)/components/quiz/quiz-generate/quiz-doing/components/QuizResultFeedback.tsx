import React from 'react';
import { InfoIcon, CheckCircle2, XCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import Reference from '../../../../reference/Reference';
import { Badge } from '@/components/ui/badge';
import { toNumber } from '@/utils/helper';
import { useTranslations } from 'next-intl';

const RESULT_STATUS = {
    WRONG: 'wrong',
    CLOSE: 'close',
    CORRECT: 'correct',
} as const;

type ResultStatus = (typeof RESULT_STATUS)[keyof typeof RESULT_STATUS];

type ResultStyle = {
    card: string;
    badge: string;
    textMain: string;
    textMuted: string;
};

type BadgeContent = {
    icon: React.ComponentType<{ className?: string }>;
    labelKey: 'correct' | 'close' | 'incorrect';
};

function getResultStyle(resultStatus: ResultStatus): ResultStyle {
    switch (resultStatus) {
        case RESULT_STATUS.CORRECT:
            return {
                card: 'border-success/30 bg-success-soft/70',
                badge: 'bg-success/10 text-success-soft-foreground border border-success/30',
                textMain: 'text-success-soft-foreground',
                textMuted: 'text-success-text',
            };
        case RESULT_STATUS.CLOSE:
            return {
                card: 'border-warning/30 bg-warning-soft/70',
                badge: 'bg-warning/10 text-warning-soft-foreground border border-warning/30',
                textMain: 'text-warning-soft-foreground',
                textMuted: 'text-warning-soft-foreground',
            };
        case RESULT_STATUS.WRONG:
        default:
            return {
                card: 'border-destructive/30 bg-destructive-soft',
                badge: 'bg-destructive/10 text-destructive-soft-foreground border border-destructive/30',
                textMain: 'text-destructive-soft-foreground',
                textMuted: 'text-destructive-text',
            };
    }
}

function getBadgeContent(resultStatus: ResultStatus): BadgeContent {
    switch (resultStatus) {
        case RESULT_STATUS.CORRECT:
            return { icon: CheckCircle2, labelKey: 'correct' };
        case RESULT_STATUS.CLOSE:
            return { icon: InfoIcon, labelKey: 'close' };
        case RESULT_STATUS.WRONG:
        default:
            return { icon: XCircle, labelKey: 'incorrect' };
    }
}

function getResultStatus(score: number | undefined, isCorrect: boolean): ResultStatus {
    const parsedScore = toNumber(score);

    if (!Number.isNaN(parsedScore)) {
        if (parsedScore <= 2) return RESULT_STATUS.WRONG;
        if (parsedScore === 3) return RESULT_STATUS.CLOSE;
        return RESULT_STATUS.CORRECT;
    }

    return isCorrect ? RESULT_STATUS.CORRECT : RESULT_STATUS.WRONG;
}

interface QuizResultFeedbackProps {
    isFreeResponse: boolean;
    isFillInBlank?: boolean;
    isCorrect: boolean;
    userAnswer?: string | number;
    correctAnswerText?: string;
    explanation?: string;
    score?: number;
    maxScore?: number;
    questionText?: string;
}

export default function QuizResultFeedback({
    isFreeResponse,
    isFillInBlank,
    isCorrect,
    correctAnswerText,
    explanation,
    score,
    maxScore,
    questionText,
}: QuizResultFeedbackProps) {
    const t = useTranslations('quiz.doing.feedback');
    const resultStatus = getResultStatus(score, isCorrect);

    const currentStyle = getResultStyle(resultStatus);

    const badgeContent = getBadgeContent(resultStatus);

    const Icon = badgeContent.icon;

    const shouldShowScore = score !== undefined && maxScore !== undefined;

    const shouldShowSuggestedAnswer =
        Boolean(correctAnswerText) && (resultStatus !== RESULT_STATUS.CORRECT || isFreeResponse || isFillInBlank);

    const shouldShowReference = Boolean(questionText) && Boolean(correctAnswerText);

    const content = `${questionText}: ${correctAnswerText} \n ${explanation}`;

    return (
        <Card className={cn('mt-6 transition-all duration-200', currentStyle?.card)}>
            <CardHeader className="flex flex-row items-center gap-2 space-y-0 border-b border-border/5 px-4 py-3">
                <Badge variant="outline" className={cn('flex items-center gap-1.5 px-3 py-1', currentStyle?.badge)}>
                    <Icon className="size-4" />
                    <span>{t(badgeContent.labelKey)}</span>
                </Badge>
            </CardHeader>

            <CardContent className="space-y-4 p-4 text-sm">
                {shouldShowScore && (
                    <div className="flex items-center gap-2">
                        <p className={cn('font-medium', currentStyle?.textMuted)}>{t('score')}</p>
                        <p className={cn('font-medium', currentStyle?.textMain)}>
                            {score} / {maxScore}
                        </p>
                    </div>
                )}

                {shouldShowSuggestedAnswer && (
                    <div className="grid gap-1">
                        <p className={cn('font-medium', currentStyle?.textMuted)}>
                            {isFreeResponse || isFillInBlank ? t('suggestedAnswer') : t('correctAnswer')}
                        </p>
                        <div className="rounded-2xl border border-border/50 bg-background/50 p-3">
                            <p className="whitespace-pre-wrap font-medium text-foreground">{correctAnswerText}</p>
                        </div>
                    </div>
                )}

                {explanation && (
                    <div className="border-t border-border/50 pt-2">
                        <p className={cn('font-medium mb-2', currentStyle?.textMain)}>{t('explanation')}</p>
                        <p className={cn('leading-relaxed', currentStyle?.textMuted)}>{explanation}</p>
                    </div>
                )}

                {shouldShowReference && (
                    <div className="mx-auto pt-2">
                        <Reference content={content} />
                    </div>
                )}
            </CardContent>
        </Card>
    );
}
