'use client';

import { createContext, memo, useContext, type ReactNode } from 'react';
import type { Node, NodeProps } from '@xyflow/react';

/**
 * What a tutor draws on the board that is not a part (the explaining player's things, arrows and pictures). It is one
 * node of the board that never takes the pointer, sits under everything the learner adds, and draws its content in
 * board coordinates, so that it moves and zooms with the board.
 */
const SceneContent = createContext<ReactNode>(null);
export const SceneContentProvider = SceneContent.Provider;

export type SceneNodeType = Node<Record<string, never>, 'scene'>;

const SceneNode = (_props: NodeProps<SceneNodeType>) => {
    void _props;
    const content = useContext(SceneContent);
    return <div className="pointer-events-none absolute left-0 top-0 size-px overflow-visible">{content}</div>;
};

export default memo(SceneNode);
