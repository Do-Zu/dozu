'use client';

import { useTranslations } from 'next-intl';
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from '@/components/ui/table';

export interface IQuestionPreview {
    questionText: string;
    choices: string[];
    correctIndex: number;
}

export default function QuestionPreview({ questions }: { questions: IQuestionPreview[] }) {
    const t = useTranslations('quiz.import');

    return (
        <Table>
            <TableHeader>
                <TableRow>
                    <TableHead className="w-[5%]">#</TableHead>
                    <TableHead className="w-[30%]">{t('question')}</TableHead>
                    <TableHead className="w-[50%]">{t('choices')}</TableHead>
                    <TableHead className="w-[10%]">{t('correct')}</TableHead>
                </TableRow>
            </TableHeader>
            <TableBody>
                {questions.map((q, index) => (
                    <TableRow key={index}>
                        <TableCell>{index + 1}</TableCell>
                        <TableCell>{q.questionText}</TableCell>
                        <TableCell>{q.choices.join(', ')}</TableCell>
                        <TableCell>{q.correctIndex}</TableCell>
                    </TableRow>
                ))}
            </TableBody>
        </Table>
    );
}
