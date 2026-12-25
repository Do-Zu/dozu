import { postRequest } from '@/api/api';
import { IGeneratedQuizItem, IQuestion } from '@/app/[locale]/question/types/question.type';
import { handleConvertToQuestionsSubmitted } from '@/app/[locale]/question/utils/handleConvertToQuestionsSubmitted';
import { correctText } from './question.utils';

export function mapGeneratedToQuestions(generated: IGeneratedQuizItem[]): IQuestion[] {
    return generated.map((item, index) => {
        const options: string[] = Array.isArray(item.o) ? [...item.o] : [];

        const normalizedOptions = options.slice(0, 4);
        while (normalizedOptions.length < 4) {
            normalizedOptions.push('');
        }

        return {
            id: index,
            questionText: item.q ?? '',
            choices: normalizedOptions,
            correctIndex:
                typeof item.idx === 'number' && item.idx >= 0 && item.idx < normalizedOptions.length ? item.idx : 0,
            questionType: item.type,
            hint: item.hint,
            explain: item.explain,
        } as IQuestion;
    });
}

/**
 * Saves generated questions without a visit to the editor, and resolves to how many were saved. One without a
 * correct answer, as stopping the generator early can leave, is not saved.
 */
export async function saveGeneratedQuestions(topicId: number, generated: IGeneratedQuizItem[]): Promise<number> {
    const answerable = mapGeneratedToQuestions(generated).filter((question) => correctText(question).trim());
    const submitted = handleConvertToQuestionsSubmitted(answerable);
    if (!submitted?.insert?.length) return 0;

    await postRequest(`/questions/batch?topicId=${topicId}`, submitted);
    return submitted.insert.length;
}
