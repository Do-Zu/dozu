import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Loader2 } from 'lucide-react';
import type { IGeneratedQuizItem } from '@/app/[locale]/question/types/question.type';
import { Button } from '@/components/ui/button';
import { toast } from '@/hooks/use-toast';
import { useGenerateContext } from '../../../context/GenerateContext';
import type { IStartGenerateFn } from '../../../types/generate.type';
import Generate from '../../generate/Generate';
import { useKeepTabMounted } from '../../workspace/KeepAliveTab';
import { saveGeneratedQuestions } from './generatedQuestions.utils';
import QuizMessage from './QuizMessage';

const CREATED_COUNT = 10;

type SaveStep =
    | { name: 'idle' }
    | { name: 'saving' }
    /** The generated questions are kept, so that saving again does not generate them again. */
    | { name: 'failed'; generated: IGeneratedQuizItem[] }
    | { name: 'nothingSaved' };

/** The usual question types and difficulty of the generator, for ten questions. */
function CreateButton({ startGenerate }: { startGenerate: IStartGenerateFn }) {
    const t = useTranslations('quiz.play.empty');
    const { options } = useGenerateContext();

    return (
        <Button
            className="h-11 px-[22px]"
            onClick={() =>
                void startGenerate(undefined, {
                    commonGenerateOptions: { ...options, numberOfItem: CREATED_COUNT },
                })
            }
        >
            {t('create')}
        </Button>
    );
}

interface IProps {
    topicId: number;
    /** Questions are saved: the quiz can start. */
    onCreated: () => void;
    onWriteOwn: () => void;
}

export default function QuizNoQuestions({ topicId, onCreated, onWriteOwn }: IProps) {
    const t = useTranslations('quiz.play.empty');
    const [step, setStep] = useState<SaveStep>({ name: 'idle' });
    const saving = useRef(false);
    const shown = useRef(true);

    useEffect(() => {
        shown.current = true;
        return () => {
            shown.current = false;
        };
    }, []);

    // Questions that are generated but not saved yet exist only here.
    useKeepTabMounted(step.name === 'saving' || step.name === 'failed');

    const save = async (generated: IGeneratedQuizItem[]) => {
        if (saving.current) return;
        saving.current = true;
        setStep({ name: 'saving' });
        try {
            const saved = await saveGeneratedQuestions(topicId, generated);
            if (!shown.current) return;
            if (saved) onCreated();
            else setStep({ name: 'nothingSaved' });
        } catch {
            if (shown.current) setStep({ name: 'failed', generated });
        } finally {
            saving.current = false;
        }
    };

    const writeOwn = (
        <Button variant="outline" className="h-11 px-[18px]" onClick={onWriteOwn}>
            {t('write')}
        </Button>
    );

    return (
        <div className="pt-[68px]">
            <QuizMessage title={t('title')} description={t('description')}>
                {step.name === 'saving' && (
                    <p role="status" className="flex items-center gap-2 py-3 text-sm text-muted-foreground">
                        <Loader2 aria-hidden className="size-4 animate-spin motion-reduce:animate-none" />
                        {t('saving')}
                    </p>
                )}
                {step.name === 'failed' && (
                    <>
                        <p role="alert" className="w-full text-sm text-destructive-text">
                            {t('saveFailed')}
                        </p>
                        <Button className="h-11 px-[22px]" onClick={() => void save(step.generated)}>
                            {t('retrySave')}
                        </Button>
                        {writeOwn}
                    </>
                )}
                {(step.name === 'idle' || step.name === 'nothingSaved') && (
                    <>
                        {step.name === 'nothingSaved' && (
                            <p role="alert" className="w-full text-sm text-destructive-text">
                                {t('nothingSaved')}
                            </p>
                        )}
                        <Generate<IGeneratedQuizItem[]>
                            type="quiz"
                            withoutCustomize
                            trigger={(startGenerate) => <CreateButton startGenerate={startGenerate} />}
                            onSuccess={(generated) => {
                                if (Array.isArray(generated) && generated.length) void save(generated);
                                else toast({ description: t('noneGenerated'), variant: 'destructive' });
                            }}
                        />
                        {writeOwn}
                    </>
                )}
            </QuizMessage>
        </div>
    );
}
