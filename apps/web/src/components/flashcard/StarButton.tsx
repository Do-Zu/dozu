'use client';

import React from 'react';
import { Star } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface StarButtonProps {
    isStarred: boolean;
    onToggle: (e: React.MouseEvent) => void;
    size?: number;
    buttonSize?: 'sm' | 'md' | 'lg';
    className?: string;
}

export default function StarButton({
    isStarred,
    onToggle,
    size = 20,
    buttonSize = 'md',
    className,
}: StarButtonProps) {
    const sizeClasses = {
        sm: 'h-6 w-6',
        md: 'h-8 w-8',
        lg: 'h-10 w-10',
    };

    return (
        <Button
            size="icon"
            variant="ghost"
            onClick={(e) => {
                e.stopPropagation();
                onToggle(e);
            }}
            className={cn(
                sizeClasses[buttonSize],
                'hover:bg-warning-soft/50 rounded-full',
                isStarred && 'text-warning',
                className
            )}
            aria-label={isStarred ? 'Unstar flashcard' : 'Star flashcard'}
        >
            <Star
                size={size}
                className={cn(
                    isStarred
                        ? 'fill-warning text-warning'
                        : 'text-subtle-foreground'
                )}
            />
        </Button>
    );
}

