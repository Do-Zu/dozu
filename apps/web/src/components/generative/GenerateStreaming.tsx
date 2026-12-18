import { ReactNode, useState, cloneElement, isValidElement } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import useGenerateStream from '../../hooks/generate/useGenerateStream';

interface IGenerateStreaming {
    trigger: ReactNode;
    previewComponent?: ReactNode | ((data: any) => ReactNode);
    loadingComponent?: ReactNode;
    previewStreamingComponent?: ReactNode | ((data: any) => ReactNode);
    content: string;
    type: string;
    onSuccess?: (data: any) => void;
    onError?: (error: any) => void;
}

const GenerateStreaming = ({
    trigger,
    previewComponent,
    loadingComponent,
    previewStreamingComponent,
    content,
    type,
    onSuccess,
    onError,
}: IGenerateStreaming) => {
    const [isCompleted, setIsCompleted] = useState(false);

    const tStream = useTranslations('generate.stream');

    const { execute, isGenerating, text: streamData, reset, stop } = useGenerateStream({
        onSuccess: (data) => {
            setIsCompleted(true);
            if (onSuccess) onSuccess(data);
        },
        onError: (err) => {
            if (onError) onError(err);
        },
    });

    const handleClick = () => {
        setIsCompleted(false);
        reset();
        execute({ content, type });
    };

    const renderContent = (component: ReactNode | ((data: any) => ReactNode), data: any) => {
        if (typeof component === 'function') {
            return component(data);
        }
        if (isValidElement(component)) {
            return cloneElement(component as any, { data });
        }
        return component;
    };

    const renderDefaultContent = (content: string, isStreaming: boolean) => (
        <div className="max-h-[60vh] w-full overflow-y-auto rounded-md border border-input bg-background px-4 py-3 text-sm shadow-sm">
            <div className="whitespace-pre-wrap leading-relaxed">
                {content}
                {isStreaming && <span className="ml-1 inline-block h-4 w-1 animate-pulse bg-primary align-middle" />}
            </div>
        </div>
    );

    if (isGenerating) {
        return (
            <div className="flex w-full flex-col items-center gap-3">
                {previewStreamingComponent
                    ? renderContent(previewStreamingComponent, streamData)
                    : renderDefaultContent(streamData, true)}
                <Button variant="outline" onClick={stop}>
                    {tStream('stop')}
                </Button>
            </div>
        );
    }

    if (isCompleted) {
        return (
            <>
                {previewComponent
                    ? renderContent(previewComponent, streamData)
                    : renderDefaultContent(streamData, false)}
            </>
        );
    }

    if (isValidElement(trigger)) {
        return cloneElement(trigger as any, { onClick: handleClick });
    }

    return <div onClick={handleClick}>{trigger}</div>;
};

export default GenerateStreaming;
