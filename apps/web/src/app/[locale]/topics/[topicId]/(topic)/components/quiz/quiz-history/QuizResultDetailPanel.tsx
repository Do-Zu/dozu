'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import QuizResultDetail from '@/app/[locale]/quiz/components/QuizResultDetail';

interface Props {
    quizDetail: any | null;
    loading: boolean;
    onBack: () => void;
}

export default function QuizResultDetailPanel({ quizDetail, loading, onBack }: Props) {
    const t = useTranslations('quiz.history');
    const tCommon = useTranslations('common');

    return (
        <div className="px-4 py-4">
            <Button variant="outline" className="mb-4" onClick={onBack}>
                ← {tCommon('actions.back')}
            </Button>

            {loading ? (
                <div className="text-muted-foreground">{t('detailLoading')}</div>
            ) : !quizDetail ? (
                <div className="text-muted-foreground">{t('detailEmpty')}</div>
            ) : (
                <>
                    <h2 className="text-xl font-semibold mb-4">{quizDetail.name || t('detailTitle')}</h2>
                    <QuizResultDetail quizResult={quizDetail} />
                </>
            )}
        </div>
    );
}
