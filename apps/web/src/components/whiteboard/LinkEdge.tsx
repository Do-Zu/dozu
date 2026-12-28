'use client';

import { memo } from 'react';
import { EdgeLabelRenderer, useInternalNode, type Edge, type EdgeProps } from '@xyflow/react';
import { edgeGeometry } from './layout';
import type { Rect } from './types';

export type LinkEdgeType = Edge<{ label: string }, 'link'>;

const rectOf = (n: NonNullable<ReturnType<typeof useInternalNode>>): Rect => ({
    x: n.internals.positionAbsolute.x,
    y: n.internals.positionAbsolute.y,
    w: n.measured.width ?? 0,
    h: n.measured.height ?? 0,
});

/** A tutor link: a curve between the two parts as they are now, with its label. It follows a part that is moved. */
const LinkEdge = ({ source, target, data }: EdgeProps<LinkEdgeType>) => {
    const a = useInternalNode(source);
    const b = useInternalNode(target);
    if (!a || !b || !a.measured.width || !b.measured.width) return null;
    const g = edgeGeometry(rectOf(a), rectOf(b));
    return (
        <>
            <g fill="none" className="stroke-muted-foreground" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                <path d={g.path} />
                <path d={g.head} />
            </g>
            {data?.label && (
                <EdgeLabelRenderer>
                    <div
                        className="pointer-events-none absolute whitespace-nowrap rounded-full bg-background px-2 py-0.5 text-sm-compact leading-[18px] text-body-foreground"
                        style={{ transform: `translate(-50%, -50%) translate(${g.label.x}px, ${g.label.y}px)` }}
                    >
                        {data.label}
                    </div>
                </EdgeLabelRenderer>
            )}
        </>
    );
};

export default memo(LinkEdge);
