import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

const Block = ({ className }: { className: string }) => <Skeleton className={cn('dark:bg-muted', className)} />;

const Bar = ({ className }: { className: string }) => <Block className={cn('rounded-full', className)} />;

/** A monogram beside a name and the line under it. */
const Connection = () => (
    <div className="flex items-center gap-3">
        <Block className="size-11 shrink-0 rounded-[10px]" />
        <div className="flex flex-1 flex-col gap-2">
            <Bar className="h-3.5 w-2/5" />
            <Bar className="h-2.5 w-3/5" />
        </div>
    </div>
);

/** What the list of connections will look like: the one in use, then the others. */
const ProvidersSkeleton = () => (
    <div aria-busy="true" className="flex flex-col gap-4 md:gap-6">
        <div className="flex flex-col gap-3.5 rounded-2xl border p-4 md:px-6 md:pb-6 md:pt-5">
            <Bar className="h-2.5 w-16" />
            <Connection />
            <Block className="h-10 w-3/5 max-w-[360px] rounded-xl" />
        </div>
        <div className="divide-y rounded-2xl border">
            {[0, 1].map((row) => (
                <div key={row} className="px-4 py-3.5">
                    <Connection />
                </div>
            ))}
        </div>
    </div>
);

export default ProvidersSkeleton;
