'use client';

import { useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import QuestionHealthCard from './QuestionHealthCard';
import { sortByHealthAsc, buildHealthPrompt } from './health.utils';
import { QuestionHealthDTO } from '../types/questionHealth.type';
import LoadingPage from '@/app/loading';
import { useTopicWorkspace } from '@/app/[locale]/topics/[topicId]/(topic)/context/TopicWorkspaceContext';
import { quizService } from '@/app/[locale]/quiz/services/quiz.service';
import { toast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';

const FILTERS: Array<'all' | 'critical' | 'weak' | 'healthy'> = ['all', 'critical', 'weak', 'healthy'];

export default function QuizHealthyTab() {
    const t = useTranslations('quiz.health');
    const { topicId, topic } = useTopicWorkspace();

    const [items, setItems] = useState<QuestionHealthDTO[]>([]);
    const [loading, setLoading] = useState(true);
    const [filter, setFilter] = useState<'all' | 'critical' | 'weak' | 'healthy'>('all');

    useEffect(() => {
        if (!topicId) return;

        setLoading(true);

        quizService
            .getQuestionHealth(topicId)
            .then((res) => {
                if (res.status === 'success') {
                    setItems(res.data.items);
                }
            })
            .finally(() => setLoading(false));
    }, [topicId]);

    const filteredItems = useMemo(() => {
        let data = [...items].sort(sortByHealthAsc);

        if (filter !== 'all') {
            data = data.filter((q) => q.healthLevel === filter);
        }

        return data;
    }, [items, filter]);

    const handleCopyHealthReport = async () => {
        const text = buildHealthPrompt(topic?.name ?? '', items);

        await navigator.clipboard.writeText(text);

        toast({
            description: t('copied'),
        });
    };

    if (loading) return <LoadingPage />;

    return (
        <div className="space-y-6">
            {/* HEADER */}
            <div className="flex items-start justify-between gap-4">
                <div>
                    <h2 className="text-lg font-semibold">{t('title')}</h2>
                    <p className="text-sm text-muted-foreground">{t('subtitle')}</p>
                </div>

                <Button
                    onClick={handleCopyHealthReport}
                    className="flex items-center gap-2 border px-3 py-2 text-sm transition "
                >
                    {t('copyForAi')}
                </Button>
            </div>

            <div className="flex gap-2">
                {FILTERS.map((f) => (
                    <Button
                        key={f}
                        onClick={() => setFilter(f)}
                        className={`rounded-3xl border px-3 py-1 text-sm transition ${
                            filter === f ? 'bg-primary text-white' : 'bg-background  text-slate-800 hover:bg-muted'
                        }`}
                    >
                        {f === 'all' ? t('filters.all') : t(`levels.${f}`)}
                    </Button>
                ))}
            </div>

            {/* LIST */}
            <div className="space-y-3">
                {filteredItems.map((item) => (
                    <QuestionHealthCard key={item.questionId} item={item} />
                ))}

                {filteredItems.length === 0 && (
                    <div className="py-10 text-center text-sm text-muted-foreground">{t('empty')}</div>
                )}
            </div>
        </div>
    );
}
