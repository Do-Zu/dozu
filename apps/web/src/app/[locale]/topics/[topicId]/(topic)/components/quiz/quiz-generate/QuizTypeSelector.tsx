'use client';

import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';
import { useTranslations } from 'next-intl';

type QuizType = 'initial' | 'new' | 'learning' | 'review' | 'wrong' | 'weak';

interface QuizTypeSelectorProps {
    onSelectQuizType: (type: QuizType) => void;
    disabledMap?: Partial<Record<QuizType, boolean>>;
    counts?: Partial<Record<QuizType, number>>;
    loading?: boolean;
}

const QUIZ_TYPES: QuizType[] = ['initial', 'new', 'learning', 'review', 'weak', 'wrong'];

const TYPE_ACCENT: Record<QuizType, string> = {
    initial: 'bg-blue-500',
    new: 'bg-purple-500',
    learning: 'bg-indigo-500',
    review: 'bg-green-500',
    weak: 'bg-yellow-500',
    wrong: 'bg-red-500',
};

export default function QuizTypeSelector({
    onSelectQuizType,
    disabledMap = {},
    counts = {},
    loading = false,
}: QuizTypeSelectorProps) {
    const t = useTranslations('quiz');

    return (
        <motion.div
            initial="hidden"
            animate="show"
            variants={{
                hidden: {},
                show: {
                    transition: {
                        staggerChildren: 0.06,
                    },
                },
            }}
            className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4"
        >
            {QUIZ_TYPES.map((type) => {
                const disabled = Boolean(disabledMap[type]) || loading;
                const count = counts[type] ?? 0;

                return (
                    <motion.button
                        key={type}
                        variants={{
                            hidden: { opacity: 0, y: 12 },
                            show: { opacity: 1, y: 0 },
                        }}
                        whileHover={!disabled ? { y: -4 } : undefined}
                        whileTap={!disabled ? { scale: 0.98 } : undefined}
                        onClick={() => !disabled && onSelectQuizType(type)}
                        disabled={disabled}
                        className={cn(
                            'relative rounded-xl border bg-background p-4 text-left transition-all',
                            'hover:shadow-md focus:outline-none',
                            disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer',
                        )}
                    >
                        {/* accent bar */}
                        <div className={cn('absolute left-0 top-0 h-full w-1 rounded-l-xl', TYPE_ACCENT[type])} />

                        <div className="pl-3">
                            <div className="flex items-center justify-between">
                                <div className="font-semibold text-base">{t(`types.${type}`)}</div>
                                <div className="text-sm text-muted-foreground">{loading ? '…' : count}</div>
                            </div>

                            <div className="mt-1 text-sm text-muted-foreground">{t(`typeDescriptions.${type}`)}</div>
                        </div>
                    </motion.button>
                );
            })}
        </motion.div>
    );
}
