import { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { GenerateProvider, useGenerateContext } from '../../context/GenerateContext';
import { Loader2, Square } from 'lucide-react';
import { useTopicWorkspace } from '../../context/TopicWorkspaceContext';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { toast } from '@/hooks/use-toast';
import { CustomizeProperties } from '@/app/[locale]/topics/[topicId]/(topic)/components/generate/CustomizeProperties';
import { isNilOrEmpty } from '@/utils';
import DataStatus from '@/components/errors/DataStatus';
import { ICustomOptions, IGenerateType, IStartGenerateFn, MultiNodeGenerateEnum } from '../../types/generate.type';
import useGenerateStream from '@/hooks/generate/useGenerateStream';
import { IGenerateOptions, ValidateGeneratedDataFn } from '@/hooks/generate/type';
import { useKeepTabMounted } from '../workspace/KeepAliveTab';

/**
 * Props for the reusable Generate<TRes> component.
 * TRes is the expected payload returned by the generate action.
 */
interface IProps<TRes> {
    /** Optional custom trigger element (e.g., a Button). If omitted, a default "Generate" button is used. */
    trigger?: (startGenerate: IStartGenerateFn) => ReactNode;
    customGenerateTrigger?: (startGenerate: IStartGenerateFn) => ReactNode;
    /** Leaves out the "customize" control that flashcard and quiz generators otherwise have. */
    withoutCustomize?: boolean;
    /** Puts the "customize" control after the trigger, as the end of the trigger's own row in a vertical menu. */
    customizeAsRowEnd?: boolean;
    /** Required type describing what to generate (domain-specific). */
    type: IGenerateType;
    /** Optional custom UI when "generating" (after request sent). Overrides the default spinner. */
    generateNode?: ReactNode;
    /** Optional preview renderer for streaming chunks (normalized list). */
    previewComponent?: (rawData: string) => ReactNode;
    /** Optional custom UI while "registering" (pre-flight/queueing). Overrides the default spinner. */
    registerNode?: ReactNode;
    /**
     * Reserved: optional label for the default trigger.
     * Note: Currently not used by the component. Prefer passing a custom "trigger" instead.
     */
    titleTrigger?: string;
    /** Callback executed right before validations and generating start (e.g., persist form state). */
    onHandleBeforeGenerate?: () => void;
    /** Callback executed after receiving generated data, used to validate generated data (using Zod and throw error) */
    validateGeneratedData?: ValidateGeneratedDataFn<TRes>;
    /** Called when generation succeeds. Receives the typed payload TRes. */
    onSuccess?: (data: TRes) => void;
    /** Called when the underlying request fails (from useGenerate). */
    onError?: (error: unknown) => void;
    /** Called for unexpected errors thrown in the flow (e.g., pre-call or parsing). */
    onFallBack?: (error: unknown) => void;
    /** Always called after attempt finishes (success or failure). Useful for cleanup. */
    onFinally?: () => void;
}

function GenerateContent<TRes>({
    type,
    trigger,
    customGenerateTrigger,
    withoutCustomize,
    customizeAsRowEnd,
    generateNode,
    previewComponent,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    registerNode,
    onHandleBeforeGenerate,
    validateGeneratedData,
    onSuccess,
    onError,
    onFallBack,
    onFinally,
}: IProps<TRes>) {
    const { contentTextOrigin } = useTopicWorkspace();

    const { options } = useGenerateContext();
    const t = useTranslations('generate.stream');

    const { isGenerating, status, text, items, error, execute, stop, retry, reset } = useGenerateStream<TRes>({
        onSuccess,
        onError,
        validateGeneratedData,
    });

    // Entry point: validates input and kicks off the generate call.
    const handleStartGenerate = async (content: string = contentTextOrigin.current, customOptions?: ICustomOptions) => {
        try {
            onHandleBeforeGenerate?.();

            if (isNilOrEmpty(content)) {
                toast({
                    description: t('noContent'),
                });
                return;
            }

            const mergedOptions: IGenerateOptions = {
                commonGenerateOptions: options,
                ...customOptions,
            };

            await execute({ content, type, options: mergedOptions });
        } catch (error) {
            onFallBack?.(error);
        } finally {
            onFinally?.();
        }
    };

    const LoadingDefault = ({ title }: { title: string }) => (
        <div className="flex min-h-24 w-full items-center justify-center py-4">
            <div className="flex items-center gap-2 text-muted-foreground">
                <Loader2 className="size-4 animate-spin" />
                <span>{title}</span>
            </div>
        </div>
    );

    // What a stopped or failed generation already produced is not thrown away: the Learner may use it.
    const keptItems = items.length > 0 && (status === 'stopped' || status === 'error');
    const applyKeptItems = () => {
        const kept = items as unknown as TRes;
        const checked = validateGeneratedData ? validateGeneratedData(kept) : null;
        if (checked && !checked.ok) {
            onError?.(checked.error);
            return;
        }
        onSuccess?.(checked?.ok ? checked.data : kept);
        reset();
    };
    // Another tab must not cancel a running generation, or throw away what a stopped one produced.
    useKeepTabMounted(isGenerating || keptItems);

    if (isGenerating) {
        return (
            <div className="flex w-full flex-col items-center gap-3">
                {previewComponent
                    ? previewComponent(text)
                    : (generateNode ?? <LoadingDefault title={t('generating')} />)}
                <Button variant="outline" className="rounded-2xl" onClick={stop}>
                    <Square className="mr-2 size-4" />
                    {t('stop')}
                </Button>
            </div>
        );
    }

    if (status === 'error' || keptItems) {
        return (
            <div className="flex min-h-24 w-full flex-col items-center justify-center gap-3 py-4">
                {status === 'error' ? (
                    <DataStatus
                        variant="error"
                        centered={false}
                        title={t('errorTitle')}
                        description={error?.message}
                        action={{ label: t('retry'), onClick: () => void retry() }}
                    />
                ) : (
                    <p className="text-sm text-muted-foreground">{t('stoppedKept')}</p>
                )}
                {keptItems && (
                    <div className="flex flex-wrap items-center justify-center gap-2">
                        <span className="text-sm text-muted-foreground">{t('keptItems', { count: items.length })}</span>
                        <Button className="rounded-2xl" onClick={applyKeptItems}>
                            {t('useItems')}
                        </Button>
                        {status === 'stopped' && (
                            <Button variant="outline" className="rounded-2xl" onClick={() => void retry()}>
                                {t('retry')}
                            </Button>
                        )}
                        <Button variant="ghost" className="rounded-2xl" onClick={reset}>
                            {t('dismiss')}
                        </Button>
                    </div>
                )}
            </div>
        );
    }

    // Idle state: show custom trigger if provided; otherwise, a centered default button.
    // To customize label/appearance, pass a "trigger" node.
    const defaultTrigger = (
        <Button onClick={() => handleStartGenerate()} className="rounded-2xl">
            {t('start')}
        </Button>
    );

    const renderCustomize = () => {
        if (withoutCustomize) return null;
        if (type === 'flashcard' || type === 'quiz' || type === MultiNodeGenerateEnum.MULTI_NODE_FLASHCARD)
            return (
                <CustomizeProperties
                    className={
                        customizeAsRowEnd
                            ? 'size-10 shrink-0 rounded-lg border-0 bg-transparent p-0 text-muted-foreground focus-visible:bg-accent data-[state=open]:bg-accent'
                            : 'mx-3'
                    }
                    method={type}
                    generateTrigger={customGenerateTrigger ?? trigger}
                    onGenerate={(content, options) => handleStartGenerate(content, options)}
                />
            );

        return <></>;
    };

    const main = trigger ? trigger(handleStartGenerate) : <div className="py-4">{defaultTrigger}</div>;

    return (
        <div className={cn('flex items-center justify-center', customizeAsRowEnd && 'w-full gap-0.5')}>
            {!customizeAsRowEnd && renderCustomize()}
            {main}
            {customizeAsRowEnd && renderCustomize()}
        </div>
    );
}

/**
 * Generate<TRes>
 * Reusable generator trigger with built-in centered button, loading states, and error UI.
 * - Idle: renders "trigger" (or a default Generate button).
 * - Registering: shows a centered spinner (or "registerNode" if provided).
 * - Generating: shows a centered spinner (or "generateNode" if provided).
 * - Error: shows a centered DataStatus with "error".
 *
 * Usage:
 * <Generate<MyPayload>
 *   type="flashcard"
 *   trigger={<Button>Generate Flashcards</Button>}
 *   onHandleBeforeGenerate={() => { validate/save form
 *   onSuccess={(data) => {/* handle success }}
 *   onError={() => { handle error }}
 *
 */
export default function Generate<TRes>(props: IProps<TRes>) {
    return (
        <GenerateProvider>
            <GenerateContent {...props} />
        </GenerateProvider>
    );
}
