'use client';

import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Trash2 } from 'lucide-react';
import { useState, useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { IQuestion } from '@/app/[locale]/question/types/question.type';
import { cn } from '@/lib/utils';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

export interface QuestionCardProps {
    question: IQuestion;
    index: number;
    onChangeText: (index: number, text: string) => void;
    onChangeChoice: (questionIdx: number, choiceIdx: number, text: string) => void;
    onChangeCorrectIndex: (questionIdx: number, correctIdx: number) => void;
    onChangeQuestionType: (questionIdx: number, questionType: string) => void;
    onChangeSingleAnswer: (questionIdx: number, text: string) => void;
    onDelete: (id: number) => void;
    allQuestions: IQuestion[];
}

// The values are what gets saved; the label keys are what is shown.
const QUESTION_TYPES = [
    { value: 'Multiple Choice', labelKey: 'multipleChoice' },
    { value: 'True or False', labelKey: 'trueOrFalse' },
    { value: 'Free Response', labelKey: 'freeResponse' },
    { value: 'Fill in the blank', labelKey: 'fillInTheBlank' },
] as const;

const QuestionCard: React.FC<QuestionCardProps> = ({
    question,
    index,
    onChangeText,
    onChangeChoice,
    onChangeCorrectIndex,
    onChangeQuestionType,
    onChangeSingleAnswer,
    onDelete,
    allQuestions,
}) => {
    const t = useTranslations('quiz.editor');
    const isSingleAnswer = question.questionType === 'Free Response' || question.questionType === 'Fill in the blank';

    const [duplicateIndexes, setDuplicateIndexes] = useState<number[]>([]);
    const [isDuplicateQuestion, setIsDuplicateQuestion] = useState(false);

    /* uplicate choices (MC / TF only) */
    useEffect(() => {
        if (isSingleAnswer) {
            setDuplicateIndexes([]);
            return;
        }

        const trimmed = question.choices.map((c) => c.trim().toLowerCase());
        const dups: number[] = [];

        trimmed.forEach((choice, idx) => {
            if (choice && trimmed.filter((c) => c === choice).length > 1) {
                dups.push(idx);
            }
        });

        setDuplicateIndexes(dups);
    }, [question.choices, isSingleAnswer]);

    /* Duplicate question text  */
    useEffect(() => {
        if (!question.questionText?.trim()) {
            setIsDuplicateQuestion(false);
            return;
        }

        const current = question.questionText.trim().toLowerCase();
        const duplicates = allQuestions.filter(
            (q) => q.id !== question.id && q.questionText?.trim().toLowerCase() === current,
        );

        setIsDuplicateQuestion(duplicates.length > 0);
    }, [question.questionText, allQuestions, index]);

    return (
        <div
            className={cn(
                'col-span-12 bg-card p-6 rounded-xl border shadow transition-all',
                isDuplicateQuestion && 'border-destructive',
            )}
        >
            {/* HEADER */}
            <div className="mb-3 flex items-center justify-between">
                {/* Question type */}
                <div className="flex items-center gap-2">
                    <span className="text-xs font-medium text-muted-foreground">{t('questionType')}</span>
                    <Select
                        value={question.questionType ?? 'Multiple Choice'}
                        onValueChange={(value) => onChangeQuestionType?.(index, value)}
                    >
                        <SelectTrigger className="h-8 w-[150px] rounded-3xl text-xs">
                            <SelectValue placeholder={t('selectType')} />
                        </SelectTrigger>
                        <SelectContent>
                            {QUESTION_TYPES.map(({ value, labelKey }) => (
                                <SelectItem
                                    className="border-border text-sm hover:cursor-pointer hover:bg-muted"
                                    key={value}
                                    value={value}
                                >
                                    {t(`questionTypes.${labelKey}`)}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </div>

                {/* Delete */}
                <Trash2
                    size={15}
                    className="cursor-pointer text-muted-foreground hover:text-destructive-text"
                    onClick={() => onDelete(question.id)}
                />
            </div>

            {/* QUESTION TEXT */}
            <Textarea
                placeholder={t('questionText')}
                value={question.questionText}
                onChange={(e) => onChangeText(index, e.target.value)}
                className={isDuplicateQuestion ? 'border-destructive focus-visible:ring-destructive' : ''}
            />

            {/* ANSWERS */}
            <div className="mt-4 space-y-2">
                {/* Free Response / Fill in the blank */}
                {isSingleAnswer ? (
                    <Input
                        value={question.choices[0] ?? ''}
                        placeholder={
                            question.questionType === 'Fill in the blank' ? t('correctAnswer') : t('suggestedAnswer')
                        }
                        onChange={(e) => {
                            onChangeSingleAnswer?.(index, e.target.value);
                        }}
                    />
                ) : (
                    /* Multiple Choice / True False */
                    question.choices.map((choice, i) => {
                        const isDuplicateChoice = duplicateIndexes.includes(i);

                        return (
                            <div key={i} className="flex items-center gap-2">
                                <input
                                    type="radio"
                                    checked={question.correctIndex === i}
                                    onChange={() => onChangeCorrectIndex(index, i)}
                                />
                                <Input
                                    value={choice}
                                    placeholder={t('choice', { number: i + 1 })}
                                    onChange={(e) => onChangeChoice(index, i, e.target.value)}
                                    className={isDuplicateChoice ? 'border-destructive focus-visible:ring-destructive' : ''}
                                />
                            </div>
                        );
                    })
                )}
            </div>
        </div>
    );
};

export default QuestionCard;
