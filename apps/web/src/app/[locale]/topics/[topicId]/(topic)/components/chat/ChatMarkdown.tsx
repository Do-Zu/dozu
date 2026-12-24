'use client';

import { Fragment, ReactNode, useMemo } from 'react';
import { Play } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { LessonChatSourceKind } from '../../types/lessonChat.type';
import { ChatBlock, ChatInline, parseChatMarkdown } from '../../utils/chatMarkdown.utils';

export interface IChatMarkdownProps {
    text: string;
    sourceKind: LessonChatSourceKind | null;
    onSeek: (seconds: number) => void;
    onGoToPage: (page: number) => void;
}

const CHIP =
    'mx-0.5 inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-info-soft px-2 py-0.5 align-baseline text-xs font-medium text-info-soft-foreground hover:underline';

/** A chat reply. Its citations are buttons that take the learner to that place of the lesson. */
export default function ChatMarkdown({ text, sourceKind, onSeek, onGoToPage }: IChatMarkdownProps) {
    const t = useTranslations('lessonOverview.chat');
    const blocks = useMemo(() => parseChatMarkdown(text, sourceKind), [text, sourceKind]);

    const inline = (nodes: ChatInline[]): ReactNode =>
        nodes.map((node, i) => {
            switch (node.type) {
                case 'text':
                    return <Fragment key={i}>{node.text}</Fragment>;
                case 'code':
                    return (
                        <code key={i} className="rounded-sm bg-muted px-1 py-0.5 text-sm-compact">
                            {node.text}
                        </code>
                    );
                case 'bold':
                    return <strong key={i}>{inline(node.children)}</strong>;
                case 'italic':
                    return <em key={i}>{inline(node.children)}</em>;
                case 'time':
                    return (
                        <button
                            key={i}
                            type="button"
                            className={CHIP}
                            onClick={() => onSeek(node.seconds)}
                            aria-label={t('seek', { time: node.label })}
                        >
                            <Play aria-hidden className="size-2.5 fill-current" />
                            {node.label}
                        </button>
                    );
                case 'page':
                    return (
                        <button
                            key={i}
                            type="button"
                            className={CHIP}
                            onClick={() => onGoToPage(node.page)}
                            aria-label={t('goToPage', { page: node.label })}
                        >
                            {t('page', { page: node.label })}
                        </button>
                    );
            }
        });

    const block = (node: ChatBlock, key: number): ReactNode => {
        if (node.type === 'code') {
            return (
                <pre key={key} className="overflow-x-auto rounded-xl bg-muted p-3 text-sm-compact">
                    <code>{node.text}</code>
                </pre>
            );
        }
        if (node.type === 'list') {
            const List = node.ordered ? 'ol' : 'ul';
            return (
                <List
                    key={key}
                    start={node.ordered ? node.start : undefined}
                    className={cn('space-y-1 pl-5', node.ordered ? 'list-decimal' : 'list-disc')}
                >
                    {node.items.map((item, i) => (
                        <li key={i}>{inline(item)}</li>
                    ))}
                </List>
            );
        }
        return (
            <p key={key}>
                {node.lines.map((line, i) => (
                    <Fragment key={i}>
                        {i > 0 && <br />}
                        {inline(line)}
                    </Fragment>
                ))}
            </p>
        );
    };

    // Neighbouring blocks of general knowledge share one label.
    const groups: Array<{ general: boolean; blocks: ChatBlock[] }> = [];
    for (const node of blocks) {
        const general = node.type !== 'code' && node.general;
        const last = groups[groups.length - 1];
        if (last && last.general === general) last.blocks.push(node);
        else groups.push({ general, blocks: [node] });
    }

    return (
        <div className="space-y-3 break-words">
            {groups.map((group, g) =>
                group.general ? (
                    <div key={g} className="space-y-2 text-muted-foreground">
                        {group.blocks.map(block)}
                        <span className="inline-block rounded-lg bg-muted px-2.5 py-0.5 text-xs">{t('general')}</span>
                    </div>
                ) : (
                    <Fragment key={g}>
                        <div className="space-y-3">{group.blocks.map(block)}</div>
                    </Fragment>
                ),
            )}
        </div>
    );
}
