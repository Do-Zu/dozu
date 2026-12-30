import { ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { CircleAlert, CircleCheck, CircleStop, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { GenerateStreamError } from '@/hooks/generate/useGenerateStream';

function Bar({ icon, title, hint, children }: { icon: ReactNode; title: string; hint: string; children?: ReactNode }) {
    return (
        <div className="pointer-events-none absolute inset-x-3 bottom-4 z-10 flex justify-center">
            <div className="pointer-events-auto flex max-w-full flex-wrap items-center justify-between gap-x-7 gap-y-3 rounded-2xl border bg-card px-4 py-3 shadow-lg">
                <div className="flex min-w-0 items-center gap-3">
                    {icon}
                    <div className="min-w-0">
                        <p role="status" className="text-sm font-semibold text-foreground">
                            {title}
                        </p>
                        <p className="text-xs text-muted-foreground">{hint}</p>
                    </div>
                </div>
                {children && <div className="flex flex-wrap gap-2">{children}</div>}
            </div>
        </div>
    );
}

/** What the generation is doing, with the way to stop it. */
export function MindmapDrawingBar({ count, onStop }: { count: number; onStop: () => void }) {
    const t = useTranslations('generate');
    return (
        <Bar
            icon={<Loader2 className="size-5 shrink-0 animate-spin" />}
            title={count > 0 ? t('mindmap.drawing') : t('mindmap.reading')}
            hint={count > 0 ? t('mindmap.soFar', { count }) : t('mindmap.readingHint')}
        >
            <Button variant="outline" onClick={onStop}>
                {t('stream.stop')}
            </Button>
        </Bar>
    );
}

interface PartialProps {
    count: number;
    /** `null` when the Learner stopped it. */
    error: GenerateStreamError | null;
    onKeep: () => void;
    onRetry: () => void;
    onDiscard: () => void;
}

/** The generation ended early: what to do with the topics that arrived. */
export function MindmapPartialBar({ count, error, onKeep, onRetry, onDiscard }: PartialProps) {
    const t = useTranslations('generate');
    // `no_provider` has no short text of its own, only the server's message.
    const reason = error && (error.code === 'no_provider' ? error.message : t(`stream.errors.${error.code}`));
    return (
        <Bar
            icon={
                error ? (
                    <CircleAlert className="size-5 shrink-0 text-destructive-text" />
                ) : (
                    <CircleStop className="size-5 shrink-0 text-muted-foreground" />
                )
            }
            title={reason ? t('mindmap.failedAfter', { reason, count }) : t('mindmap.stoppedAfter', { count })}
            hint={t('mindmap.notSaved')}
        >
            <Button onClick={onKeep}>{t('mindmap.keep')}</Button>
            <Button variant="outline" onClick={onRetry}>
                {t('stream.retry')}
            </Button>
            <Button variant="ghost" onClick={onDiscard}>
                {t('mindmap.discard')}
            </Button>
        </Bar>
    );
}

export function MindmapSavedBar({ count }: { count: number }) {
    const t = useTranslations('generate.mindmap');
    return (
        <Bar
            icon={<CircleCheck className="size-5 shrink-0 text-success-text" />}
            title={t('saved')}
            hint={t('topics', { count })}
        />
    );
}

/** The generation failed before anything could be drawn. */
export function MindmapFailedCard({
    error,
    onRetry,
    onCreateManually,
}: {
    error: GenerateStreamError | null;
    onRetry: () => void;
    onCreateManually: () => void;
}) {
    const t = useTranslations('generate');
    return (
        <div role="alert">
            <h2 className="mb-2 flex items-center gap-2 text-lg font-semibold">
                <CircleAlert className="size-5 shrink-0 text-destructive-text" />
                {t('stream.errorTitle')}
            </h2>
            {error?.message && <p className="mb-2 text-sm text-muted-foreground">{error.message}</p>}
            <p className="mb-6 text-sm text-muted-foreground">{t('mindmap.nothingArrived')}</p>
            <div className="flex flex-wrap gap-2">
                <Button onClick={onRetry}>{t('stream.retry')}</Button>
                <Button variant="outline" onClick={onCreateManually}>
                    {t('mindmap.createManually')}
                </Button>
            </div>
        </div>
    );
}
