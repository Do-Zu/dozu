import { cn } from '@/lib/utils';
import { getProviderMonogram } from '@/utils/ai/providerView';

/** Decoration beside a Provider Connection's name, so it is hidden from screen readers. */
const ProviderMonogram = ({ kind, className }: { kind: string; className?: string }) => (
    <span
        aria-hidden="true"
        className={cn(
            'inline-flex size-9 shrink-0 items-center justify-center rounded-[10px] border bg-muted text-sm-compact font-semibold',
            className,
        )}
    >
        {getProviderMonogram(kind)}
    </span>
);

export default ProviderMonogram;
