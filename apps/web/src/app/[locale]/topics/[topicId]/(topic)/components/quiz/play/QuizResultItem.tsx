import { useTranslations } from 'next-intl';
import { Check, X } from 'lucide-react';
import type { IQuizResultItem } from './quizResult.utils';

function AnswerLine({ right, label, text }: { right: boolean; label: string; text: string }) {
    const Icon = right ? Check : X;
    return (
        <div className={`flex items-start gap-2 text-sm ${right ? 'text-success-text' : 'text-destructive-text'}`}>
            <Icon aria-hidden className="size-[18px] shrink-0" strokeWidth={2.5} />
            <span className="min-w-0 whitespace-pre-line break-words">
                <span className="sr-only">{label} </span>
                {text}
            </span>
        </div>
    );
}

/** A missed question shows the Learner's answer and the right one; a right one only the answer given. */
export default function QuizResultItem({ item }: { item: IQuizResultItem }) {
    const t = useTranslations('quiz.play.results');

    return (
        <li className="flex flex-col gap-1.5 border-t py-4">
            <div className="whitespace-pre-line break-words text-base font-medium leading-snug">
                {item.question.questionText}
            </div>
            {item.correct ? (
                <AnswerLine right label={t('yourAnswer')} text={item.answerText ?? item.correctText} />
            ) : (
                <>
                    <AnswerLine right={false} label={t('yourAnswer')} text={item.answerText ?? t('notStored')} />
                    <AnswerLine right label={t('rightAnswer')} text={item.correctText} />
                </>
            )}
        </li>
    );
}
