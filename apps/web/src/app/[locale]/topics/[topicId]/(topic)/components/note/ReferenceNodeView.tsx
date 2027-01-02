'use client';

import { NodeViewContent, NodeViewWrapper, ReactNodeViewProps } from '@tiptap/react';
import { ExternalLink, FileText, Play } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import toastHelper from '@/utils/toast.helper';
import { useTopicWorkspace } from '../../context/TopicWorkspaceContext';
import noteReferenceUtils from '../../utils/note-reference.utils';

export default function ReferenceNodeView({ node }: ReactNodeViewProps) {
    const t = useTranslations('topic.workspace.note');
    const { seekTo, setPageNumber } = useTopicWorkspace();
    const encodedRef = node.attrs.dataReference as string | null;
    const [copied, setCopied] = useState(false);

    const reference = useMemo(() => (encodedRef ? noteReferenceUtils.decodeReference(encodedRef) : null), [encodedRef]);

    const page = reference?.type === 'file' ? reference.page : undefined;
    const timestamp = reference?.type === 'file' ? undefined : reference?.timestamp;

    // If no reference, render as a normal paragraph
    if (!reference || (page == null && timestamp == null)) {
        return (
            <NodeViewWrapper as="p">
                {/* a div, the default, may not stand inside a paragraph */}
                <NodeViewContent<'span'> as="span" />
            </NodeViewWrapper>
        );
    }

    const position = timestamp != null ? noteReferenceUtils.formatPosition(timestamp) : t('page', { page: page! });
    const url = noteReferenceUtils.getOriginUrl(reference);

    const jump = () => {
        if (timestamp != null) seekTo(timestamp);
        else setPageNumber(page!);
    };

    const copyLink = async () => {
        try {
            await navigator.clipboard.writeText(url!);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch {
            toastHelper.showErrorMessage(t('copyFailed'));
        }
    };

    return (
        <NodeViewWrapper className="reference-line" data-reference={encodedRef}>
            {/* the actions open from the chip, so that pointing at the text never covers the line under it */}
            <div contentEditable={false} className="group relative shrink-0 select-none">
                <button type="button" onClick={jump} aria-label={t('jumpTo', { position })} className="reference-chip">
                    {timestamp != null ? <Play className="size-3 fill-current" /> : <FileText className="size-3" />}
                    {position}
                </button>
                {url && (
                    // laid over the next line, so that showing it moves nothing
                    <div className="absolute left-0 top-full z-20 hidden pt-1 group-hover:block group-has-[:focus-visible]:block">
                        <div className="flex w-max gap-1 rounded-xl border bg-background p-1 shadow-md">
                            <Button type="button" variant="outline" size="sm" onClick={copyLink}>
                                {copied ? t('copied') : t('copyLink')}
                            </Button>
                            <Button variant="outline" size="sm" asChild>
                                <a href={url} target="_blank" rel="noopener noreferrer">
                                    {t('openYoutube')}
                                    <ExternalLink className="ml-1 size-3" />
                                </a>
                            </Button>
                        </div>
                    </div>
                )}
            </div>
            <NodeViewContent className="min-w-0 flex-1" />
        </NodeViewWrapper>
    );
}
