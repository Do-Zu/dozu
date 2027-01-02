'use client';

import React from 'react';
import { ArrowRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';

import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import useFetch from '@/hooks/useFetch';
import { METHOD_LEARNING } from '@/utils/constants/resource';
import { ROUTES } from '@/utils/constants/routes';

interface ICurrentLearningProgressResponse {
    topic: { topicId: number; name: string; description: string | null };
    progress: {
        totalItems: number;
        completedItems: number;
        remain: number;
        percentComplete: number;
        type: 'flashcard' | 'question';
    };
}

const SEGMENTS = 20;

export default function CurrentProcessLearning() {
    const t = useTranslations('home.currentProcessLearning');
    const router = useRouter();
    const { data, loading, error } = useFetch<ICurrentLearningProgressResponse>('/tracking/current-learning');

    if (loading) {
        return (
            <div className="space-y-4 py-3">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-11 w-3/4" />
                <Skeleton className="h-2 w-full max-w-md" />
                <Skeleton className="h-12 w-44 rounded-xl" />
            </div>
        );
    }

    // nothing to resume: the composer and the lessons stand on their own
    if (error || !data?.topic) return null;

    const { topic, progress } = data;
    const percent = Math.round(Math.min(100, Math.max(0, progress?.percentComplete ?? 0)));
    const filled = Math.round((percent / 100) * SEGMENTS);
    const isQuestion = progress?.type === 'question';

    const resume = () =>
        router.push(
            ROUTES.TOPIC_WORKSPACE({
                topicId: topic.topicId,
                tab: isQuestion ? METHOD_LEARNING.QUIZ : METHOD_LEARNING.FLASHCARD,
            }),
        );

    return (
        <section aria-labelledby="current-lesson" className="flex flex-col gap-4 py-3">
            <p className="font-geist text-xs text-muted-foreground">
                {t('title')} · {isQuestion ? t('quiz') : t('flashcards')}
            </p>
            <h1
                id="current-lesson"
                className="line-clamp-2 break-words text-3xl font-semibold tracking-tight md:text-5xl"
            >
                {topic.name}
            </h1>
            <div className="flex max-w-md flex-col gap-2">
                <div
                    role="progressbar"
                    aria-label={t('progress')}
                    aria-valuenow={percent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    className="flex gap-[3px]"
                >
                    {Array.from({ length: SEGMENTS }, (_, i) => (
                        <span key={i} className={`h-1.5 flex-1 rounded-sm ${i < filled ? 'bg-brand' : 'bg-border'}`} />
                    ))}
                </div>
                <div className="flex justify-between text-sm-compact text-muted-foreground">
                    <span>
                        {isQuestion
                            ? t('questionsRemaining', { count: progress?.remain ?? 0 })
                            : t('cardsRemaining', { count: progress?.remain ?? 0 })}
                    </span>
                    <span className="font-geist">{percent}%</span>
                </div>
            </div>
            <Button
                onClick={resume}
                className="h-12 w-full rounded-full bg-brand px-6 text-md text-brand-foreground hover:bg-brand-hover sm:w-fit"
            >
                {t('continueButton')}
                <ArrowRight />
            </Button>
        </section>
    );
}
