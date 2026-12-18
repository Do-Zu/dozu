'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Background, BackgroundVariant, ColorMode, Controls, Panel, ReactFlow, useReactFlow } from '@xyflow/react';
import { setRouterRef } from '@/utils/routerService';

import ViewFileButton from '../../../../components/mindmap/button/ViewFileButton';
import CustomReactFlowNode from '../components/CustomReactFlowNode';
import FileSheet from '../components/FileSheet';
import FloatingEdge from '../components/FloatingEdge';
// import NodeSheet from '../components/NodeSheet';
import { useMindMapContext } from '../context/MindMapContext';

import '@xyflow/react/dist/style.css';
import { useTheme } from 'next-themes';
import { useSetCenterOnRoot } from '../hooks/useSetCenterOnRoot';

import MindmapButtonsPanel from '../components/MindmapButtonsPanel';
import RoadmapButtonPanel from '../components/RoadmapButtonPanel';

const defaultEdgeOptions = {
    type: 'floating',
};

const nodeTypes = {
    'custom-react-flow-node': CustomReactFlowNode,
};

const edgeTypes = {
    floating: FloatingEdge,
};

export default function page() {
    const { resolvedTheme } = useTheme();
    const colorMode = resolvedTheme as ColorMode;
    const router = useRouter();

    const { topicId, nodes, edges, onNodesChange, onEdgesChange } = useMindMapContext();

    useEffect(() => {
        setRouterRef(router);
    }, [router]);

    useSetCenterOnRoot({ nodes });

    if (!topicId) {
        return <div>No topic id is provided</div>;
    }

    return (
        <div className="w-full h-full">
            <ReactFlow
                nodes={nodes}
                edges={edges}
                nodeTypes={nodeTypes}
                edgeTypes={edgeTypes}
                onNodesChange={onNodesChange}
                onEdgesChange={onEdgesChange}
                colorMode={colorMode}
                fitView
            >
                {/* <Panel position="top-left">
                    <ViewFileButton />
                </Panel> */}

                <MindmapButtonsPanel />
                <RoadmapButtonPanel />
                <FileSheet />
                {/* <NodeSheet /> */}
                <Controls />
                <Background variant={BackgroundVariant.Dots} gap={12} size={1} />
            </ReactFlow>
        </div>
    );
}
