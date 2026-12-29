'use client';

import { memo } from 'react';
import { Handle, NodeToolbar, Position, type Node, type NodeProps } from '@xyflow/react';
import { MessageCircle } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { NO_DRAG, useBoardUi } from './BoardUi';
import { sourceLabel } from './sourceLabel';
import type { BoardPartView } from './types';

export interface PartData extends Record<string, unknown> {
    part: BoardPartView;
    /** The title as shown: numbered for a step. */
    title: string;
    isSlot: boolean;
    /** The text of the box once the learner has answered. */
    filledWith?: string;
    /** The latest answer pointed at this part. */
    lit: boolean;
    /** For a screen reader: where each link of this part goes. */
    links: { label: string; to: string }[];
    toolbarBelow: boolean;
    toolbarAlign: 'start' | 'center' | 'end';
    size: { w: number; h: number };
}

export type PartNodeType = Node<PartData, 'part'>;

const PartNode = ({ data, selected }: NodeProps<PartNodeType>) => {
    const t = useTranslations('whiteboard');
    const ui = useBoardUi();
    const { part, isSlot, filledWith, title, lit } = data;
    const empty = isSlot && !filledWith;
    const filled = isSlot && !!filledWith;
    const source = sourceLabel(part, t);

    const links = data.links.map((l) => (l.label ? t('linkTo', { label: l.label, title: l.to }) : t('linkToPlain', { title: l.to })));

    return (
        <>
            {selected && ui.tool === 'select' && (ui.canAsk || (!empty && !!source)) && (
                <NodeToolbar isVisible position={data.toolbarBelow ? Position.Bottom : Position.Top} align={data.toolbarAlign} offset={10} className={NO_DRAG}>
                    <div className="flex items-center whitespace-nowrap rounded-xl border bg-popover p-1 text-popover-foreground shadow-md">
                        {ui.canAsk && (
                            <Button
                                type="button"
                                variant="ghost"
                                className="h-11 rounded-lg px-3.5 text-sm"
                                onClick={() => ui.askAbout(part.id)}
                            >
                                <MessageCircle aria-hidden />
                                {t('askAboutThis')}
                            </Button>
                        )}
                        {!empty && source && <span className="pl-1 pr-3 text-sm-compact text-muted-foreground">{source}</span>}
                    </div>
                </NodeToolbar>
            )}
            {/* React Flow draws a link only between nodes that have a handle; the link itself is drawn by LinkEdge */}
            <Handle type="target" position={Position.Top} isConnectable={false} className="!pointer-events-none !opacity-0" />
            <Handle type="source" position={Position.Bottom} isConnectable={false} className="!pointer-events-none !opacity-0" />
            <div
                style={{ width: data.size.w, minHeight: data.size.h }}
                className={cn(
                    'box-border flex flex-col items-center justify-center rounded-xl px-3.5 py-2.5 text-center shadow-sm',
                    empty && 'border-2 border-dashed border-brand bg-info-soft text-info-soft-foreground',
                    filled && 'border-2 border-solid border-brand bg-info-soft text-foreground',
                    !isSlot && 'border border-border-strong bg-card text-card-foreground',
                    lit && 'border-2 border-brand ring-4 ring-info-soft',
                    selected && 'outline outline-2 outline-offset-2 outline-brand',
                )}
                data-lit={lit ? 'true' : undefined}
            >
                {empty ? (
                    <>
                        <span aria-hidden className="text-xl font-semibold">
                            ?
                        </span>
                        <span className="sr-only">{t('emptyBox')}</span>
                    </>
                ) : (
                    <>
                        <span className="text-sm font-semibold leading-5">{filled ? filledWith : title}</span>
                        {!filled && part.note && <span className="text-sm-compact leading-[18px] text-body-foreground">{part.note}</span>}
                        {source && <span className="mt-0.5 text-xs leading-4 text-muted-foreground">{source}</span>}
                    </>
                )}
                {lit && <span className="sr-only">{t('litPart')}</span>}
                {links.length > 0 && <span className="sr-only">{t('linksTo', { links: links.join('; ') })}</span>}
            </div>
        </>
    );
};

export default memo(PartNode);
