import React from 'react';
import Image from 'next/image';
import { ArrowRight, MoreVertical } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';

import { ITopic } from '../../types/topic.type';

interface Props {
    topic: ITopic;
    onOpen: (topic: ITopic) => void;
    menuContent: (topic: ITopic) => React.ReactNode;
}

/** the share of a lesson's cards that are not new, being learned or due */
export function lessonProgress({ flashcardCounts: counts }: ITopic): number {
    if (!counts?.total) return 0;
    const done = counts.total - (counts.new + counts.learning + counts.review);
    return Math.min(100, Math.max(0, Math.round((done / counts.total) * 100)));
}

export default function TopicRow({ topic, onOpen, menuContent }: Props) {
    const t = useTranslations('home.contentLibrary');
    const { name, description, imageUrl, flashcardCounts: counts } = topic;
    const progress = lessonProgress(topic);

    const status = counts?.review
        ? t('status.due', { count: counts.review })
        : counts?.learning
          ? t('status.learning', { count: counts.learning })
          : counts?.new
            ? t('status.new', { count: counts.new })
            : description;

    return (
        <li className="flex items-center gap-1 border-b">
            <button
                type="button"
                onClick={() => onOpen(topic)}
                className="group flex min-w-0 flex-1 items-center gap-3 rounded-xl py-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring sm:gap-4"
            >
                <span
                    aria-hidden="true"
                    className="relative flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-[10px] bg-muted font-geist text-sm-compact uppercase"
                >
                    {imageUrl ? <Image fill alt="" src={imageUrl} className="object-cover" /> : name.slice(0, 2)}
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate text-md font-medium">{name}</span>
                    <span className="truncate text-sm-compact text-muted-foreground">{status}</span>
                </span>
                <span aria-hidden="true" className="hidden h-1 w-44 rounded-full bg-border sm:block">
                    <span className="block h-1 rounded-full bg-brand" style={{ width: `${progress}%` }} />
                </span>
                <span className="w-10 text-right font-geist text-sm-compact text-muted-foreground">{progress}%</span>
                <ArrowRight
                    aria-hidden="true"
                    className="size-4 shrink-0 transition-transform group-hover:translate-x-1"
                />
            </button>
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <Button
                        variant="ghost"
                        size="icon"
                        className="size-11 shrink-0 rounded-xl text-muted-foreground"
                        aria-label={t('options', { name })}
                    >
                        <MoreVertical />
                    </Button>
                </DropdownMenuTrigger>
                {menuContent(topic)}
            </DropdownMenu>
        </li>
    );
}
