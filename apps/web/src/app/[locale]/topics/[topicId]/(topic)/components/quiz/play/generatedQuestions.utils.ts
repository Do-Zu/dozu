import { postRequest } from '@/api/api';
import { IGeneratedQuizItem, IQuestion } from '@/app/[locale]/question/types/question.type';
import { handleConvertToQuestionsSubmitted } from '@/app/[locale]/question/utils/handleConvertToQuestionsSubmitted';
import { correctText } from './question.utils';

const CHOICE_COUNT = 4;

/** Whether `idx` names one of options that can all be kept. */
const hasUsableAnswer = ({ o, idx }: IGeneratedQuizItem): boolean =>
    Array.isArray(o) && o.length <= CHOICE_COUNT && Number.isInteger(idx) && idx >= 0 && idx < o.length;

/** A question without a usable answer is left out: marking another option as correct would teach it as right. */
export function mapGeneratedToQuestions(generated: IGeneratedQuizItem[]): IQuestion[] {
    return generated.filter(hasUsableAnswer).map((item, index) => {
        const normalizedOptions = [...item.o];
        while (normalizedOptions.length < CHOICE_COUNT) {
            normalizedOptions.push('');
        }

        return {
            id: index,
            questionText: item.q ?? '',
            choices: normalizedOptions,
            correctIndex: item.idx,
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
