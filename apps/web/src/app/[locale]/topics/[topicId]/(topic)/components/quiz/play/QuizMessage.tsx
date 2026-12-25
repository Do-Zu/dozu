import { ReactNode } from 'react';

interface IProps {
    title: string;
    description?: string;
    /** The buttons. */
    children?: ReactNode;
}

/** A state of the quiz that is a title, a sentence and what can be done about it. */
export default function QuizMessage({ title, description, children }: IProps) {
    return (
        <div className="flex flex-col items-center gap-2 py-[120px] text-center">
            <h2 className="text-[22px] font-semibold leading-snug">{title}</h2>
            {description && (
                <p className="max-w-[420px] text-md leading-relaxed text-muted-foreground">{description}</p>
            )}
            {children && <div className="flex w-full flex-wrap items-start justify-center gap-2 pt-4">{children}</div>}
        </div>
    );
}
