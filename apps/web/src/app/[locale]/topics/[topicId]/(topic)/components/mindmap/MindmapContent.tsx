import CustomReactFlowNode from '@/app/[locale]/mindmap/components/CustomReactFlowNode';
import FloatingEdge from '@/app/[locale]/mindmap/components/FloatingEdge';
import MindmapButtonsPanel from '@/app/[locale]/mindmap/components/MindmapButtonsPanel';
import NodeDetails from '@/app/[locale]/topics/[topicId]/(topic)/components/mindmap/node/NodeDetails';
import { useMindMapContext } from '@/app/[locale]/mindmap/context/MindMapContext';
import Spinner from '@/components/ui/spinner';
import { ColorMode, ReactFlow, Controls, Background, BackgroundVariant, Panel } from '@xyflow/react';
// import { Background, BackgroundVariant, ColorMode, Controls, Panel, ReactFlow, useReactFlow } from '@xyflow/react';
import { useTheme } from 'next-themes';
import { useTranslations } from 'next-intl';
import React, { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { getFilteredEdges, getFilteredNodes } from '@/utils/mindmap/mindmapUtils';
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@/components/ui/resizable';
import NodeFlashcardsBrowse from '../flashcard/node/NodeFlashcardsBrowse';
import { useAppSelector } from '@/stores/hooks';
import { useDispatch } from 'react-redux';
import { closeSheet } from '@/stores/features/mindmap/selectedNodeSlice';
import NodeFlashcardsEdit from '../flashcard/node/NodeFlashcardsEdit';
import NodeFlashcardsLinker from '../flashcard/node/NodeFlashcardsLinker';
import NodeFlashcardsLearning from '../flashcard/node/NodeFlashcardsLearning';
import { IGenerateNodeFlashcardsItem } from '../../types/generate.type';
import MultiNodeFlashcardsPreview from '../flashcard/node/MultiNodeFlashcardsPreview';
import MultiNodeGeneratePanel from '../flashcard/node/MultiNodeGeneratePanel';
import MindmapGenerate from './components/MindmapGenerate';
import RoadmapButtonPanel from '@/app/[locale]/mindmap/components/RoadmapButtonPanel';
import { useTopicWorkspace } from '../../context/TopicWorkspaceContext';
import Roadmap from './components/Roadmap';
import { useKeepTabMounted, useTabShown } from '../workspace/KeepAliveTab';
import { useMindmapGeneration } from '../../hooks/useMindmapGeneration';
import { DEFAULT_GENERATE_OPTIONS } from '../../context/GenerateContext';
import { AppEdge, AppNode, IMindmapGenerateOptions } from '@/types/mindmap/mindmap.type';
import {
    MindmapDrawingBar,
    MindmapFailedCard,
    MindmapPartialBar,
    MindmapSavedBar,
} from './components/MindmapGenerationBar';

//set react flow to use custom nodes & edges
const nodeTypes = {
    'custom-react-flow-node': CustomReactFlowNode,
};
const edgeTypes = {
    floating: FloatingEdge,
};

const NEWEST_NODE_CLASS = 'rounded-xl ring-2 ring-primary ring-offset-2 ring-offset-background';
const SAVED_NOTICE_MS = 4000;

type FlashcardsViewMode = 'idle' | 'browse' | 'edit' | 'link' | 'learning' | 'multiNodePreview';

type NodeFlashcardPanelMode = {
    mode: 'flashcard';
    data: {
        viewMode: FlashcardsViewMode;
    };
};

type NodeRoadmapPanelMode = {
    mode: 'roadmap';
};

type NodePanelMode = NodeFlashcardPanelMode | NodeRoadmapPanelMode | { mode: 'idle' };

const MindmapContent = () => {
    const t = useTranslations('generate.mindmap');
    const {
        isLoading,
        nodes,
        edges,
        setNodes,
        setEdges,
        onNodesChange,
        onEdgesChange,
        saveMindmap,
        hasInitialized,
        fitView,
    } = useTopicWorkspace();

    const [showGenerateModal, setShowGenerateModal] = useState(false);
    const [hasShownModal, setHasShownModal] = useState(false);
    const [savePending, setSavePending] = useState(false);
    /** How many topics were just saved, while the canvas says so. */
    const [savedCount, setSavedCount] = useState<number | null>(null);

    // node flashcards section
    const dispatch = useDispatch();
    const selectedNodeData = useAppSelector((state) => state.selectedNodeSlice.selectedNodeData);
    const selectedNodeIds = useAppSelector((state) => state.selectedNodeSlice.selectedNodeIds);
    const hiddenNodeIds = useAppSelector((state) => state.selectedNodeSlice.hiddenNodeIds);

    const isSheetOpen = useAppSelector((state) => state.selectedNodeSlice.isSheetOpen);

    const [isFlashcardsPanelFullscreen, setIsFlashcardsPanelFullscreen] = useState<boolean>(false);
    const [generatedNodeFlashcards, setGeneratedNodeFlashcards] = useState<IGenerateNodeFlashcardsItem[]>([]);

    const [nodePanelMode, setNodePanelMode] = useState<NodePanelMode>({ mode: 'idle' });
    const isNodeFlashcardsPanelOpen = nodePanelMode.mode === 'flashcard' && nodePanelMode.data.viewMode !== 'idle';
    const flashcardsViewMode = nodePanelMode.mode === 'flashcard' ? nodePanelMode.data.viewMode : 'idle';

    const isRoadmapPanelOpen = nodePanelMode.mode === 'roadmap';

    // Generated cards of several nodes are only in this preview until they are saved.
    useKeepTabMounted(flashcardsViewMode === 'multiNodePreview');
    const shown = useTabShown();

    const generation = useMindmapGeneration({ onGenerated, shown });
    const isGenerationOpen = generation.phase !== 'idle';
    // An unfinished map is only on this screen until it is saved.
    useKeepTabMounted(isGenerationOpen || savePending);

    function onFlashcardsViewOpen(viewMode: FlashcardsViewMode) {
        dispatch(closeSheet());
        setNodePanelMode({
            mode: 'flashcard',
            data: { viewMode },
        });
    }

    function onFlashcardsViewClose() {
        setNodePanelMode({ mode: 'idle' });
        setIsFlashcardsPanelFullscreen(false);
        requestAnimationFrame(() => {
            fitView({ duration: 800 });
        });
    }

    function onNodeDetailsClose() {
        dispatch(closeSheet());
        setNodePanelMode({ mode: 'idle' });
        requestAnimationFrame(() => {
            fitView({ duration: 800 });
        });
    }

    function onGenerateMultiNodeFlashcardsSuccess(data: IGenerateNodeFlashcardsItem[]) {
        setGeneratedNodeFlashcards(data);
        dispatch(closeSheet());
        setNodePanelMode({
            mode: 'flashcard',
            data: {
                viewMode: 'multiNodePreview',
            },
        });
    }

    function onFlashcardsPanelToggle() {
        setIsFlashcardsPanelFullscreen((prev) => !prev);
    }

    function onRoadmapOpen() {
        dispatch(closeSheet());
        setNodePanelMode({ mode: 'roadmap' });
        requestAnimationFrame(() => {
            fitView({ duration: 800 });
        });
    }

    function onRoadmapClose() {
        setNodePanelMode({ mode: 'idle' });
        requestAnimationFrame(() => {
            fitView({ duration: 800 });
        });
    }

    const showNodeFlashcardsPanel = useCallback(() => {
        if (!selectedNodeData) return null;
        if (flashcardsViewMode === 'browse') {
            return (
                <NodeFlashcardsBrowse
                    nodeId={selectedNodeData.nodeId}
                    onClose={onFlashcardsViewClose}
                    isFullscreen={isFlashcardsPanelFullscreen}
                    onPanelToggle={onFlashcardsPanelToggle}
                />
            );
        }
        if (flashcardsViewMode === 'edit') {
            return (
                <NodeFlashcardsEdit
                    nodeId={selectedNodeData.nodeId}
                    onClose={onFlashcardsViewClose}
                    isFullscreen={isFlashcardsPanelFullscreen}
                    onPanelToggle={onFlashcardsPanelToggle}
                />
            );
        }
        if (flashcardsViewMode === 'link') {
            return (
                <NodeFlashcardsLinker
                    nodeId={selectedNodeData.nodeId}
                    onClose={onFlashcardsViewClose}
                    isFullscreen={isFlashcardsPanelFullscreen}
                    onPanelToggle={onFlashcardsPanelToggle}
                />
            );
        }
        if (flashcardsViewMode === 'learning') {
            return (
                <NodeFlashcardsLearning
                    nodeId={selectedNodeData.nodeId}
                    onClose={onFlashcardsViewClose}
                    isFullscreen={isFlashcardsPanelFullscreen}
                    onPanelToggle={onFlashcardsPanelToggle}
                />
            );
        }
        if (flashcardsViewMode === 'multiNodePreview') {
            return (
                <MultiNodeFlashcardsPreview
                    generatedNodeFlashcards={generatedNodeFlashcards}
                    onClose={onFlashcardsViewClose}
                    isFullscreen={isFlashcardsPanelFullscreen}
                    onPanelToggle={onFlashcardsPanelToggle}
                />
            );
        }
    }, [selectedNodeData?.nodeId, flashcardsViewMode]);

    useEffect(() => {
        if (isSheetOpen) {
            setNodePanelMode({ mode: 'idle' });
        }
    }, [isSheetOpen]);

    useEffect(() => {
        if (hasInitialized && !hasShownModal && nodes.length === 1) {
            setShowGenerateModal(true);
            setHasShownModal(true);
        }
    }, [hasInitialized, hasShownModal, nodes.length]);

    const handleManualCreation = () => {
        setShowGenerateModal(false);
    };

    //pass website color theme along to react flow
    const { resolvedTheme } = useTheme();
    const colorMode = resolvedTheme as ColorMode;

    function onGenerate(content: string, mindmapGenerateOptions: IMindmapGenerateOptions) {
        dispatch(closeSheet());
        setNodePanelMode({ mode: 'idle' });
        setSavedCount(null);
        generation.start(content, { commonGenerateOptions: DEFAULT_GENERATE_OPTIONS, mindmapGenerateOptions });
    }

    function onGenerated(map: { nodes: AppNode[]; edges: AppEdge[] }) {
        setNodes(map.nodes);
        setEdges(map.edges);
        setSavePending(true);
        setShowGenerateModal(false);
        setTimeout(function () {
            requestAnimationFrame(() => {
                fitView({ duration: 800 });
            });
        }, 100);
    }

    function onCreateManually() {
        generation.discard();
        handleManualCreation();
    }

    /** Saves the map that was just generated or kept, then has the canvas say so. A failure shows its own toast. */
    async function saveGeneratedMindmap() {
        setSavePending(false);
        if (await saveMindmap({ quiet: true })) setSavedCount(nodes.length);
    }

    // `onGenerated` cannot save by itself: `saveMindmap` sends the nodes of the render it was made in. So it sets
    // `savePending`, and this saves on the next render, when the new nodes are in place.
    useEffect(() => {
        if (savePending) void saveGeneratedMindmap();
    }, [savePending, saveMindmap]);

    // The "Mind map saved" notice goes away by itself. A new notice, or leaving the screen, cancels the old timer.
    useEffect(() => {
        if (savedCount === null) return;
        const timer = setTimeout(() => setSavedCount(null), SAVED_NOTICE_MS);
        return () => clearTimeout(timer);
    }, [savedCount]);

    if (isLoading) {
        return <Spinner />;
    }

    const filteredNodes = getFilteredNodes(nodes, hiddenNodeIds);
    const filteredEdges = getFilteredEdges(edges, hiddenNodeIds);

    // While a map is generated the canvas shows it instead of the lesson's own, and nothing on it can be edited.
    const isDrawing = generation.nodes.length > 0;
    const newestNodeId = generation.phase === 'running' ? generation.nodes.at(-1)?.id : undefined;
    const drawnNodes = generation.nodes.map((node) =>
        node.id === newestNodeId ? { ...node, className: NEWEST_NODE_CLASS } : node,
    );
    const isStartPopupOpen = showGenerateModal && !isGenerationOpen;
    const isPopupOpen = isStartPopupOpen || generation.phase === 'failed';

    return (
        <div className="relative size-full">
            <ResizablePanelGroup direction="horizontal">
                <ResizablePanel defaultSize={50} minSize={35} className={isFlashcardsPanelFullscreen ? 'hidden' : ''}>
                    <ReactFlow
                        nodes={isDrawing ? drawnNodes : filteredNodes}
                        edges={isDrawing ? generation.edges : filteredEdges}
                        nodeTypes={nodeTypes}
                        edgeTypes={edgeTypes}
                        onNodesChange={isDrawing ? generation.onNodesChange : onNodesChange}
                        onEdgesChange={isDrawing ? undefined : onEdgesChange}
                        nodesDraggable={!isGenerationOpen}
                        nodesConnectable={!isGenerationOpen}
                        elementsSelectable={!isGenerationOpen}
                        // no event: the view was moved by the app, not by the Learner
                        onMoveStart={(event) => event && generation.stopFollowing()}
                        colorMode={colorMode}
                        fitView
                        minZoom={0.001}
                        // a map that is out of sight must not lose its selected nodes to a key pressed elsewhere
                        deleteKeyCode={shown && !isGenerationOpen ? 'Backspace' : null}
                        className={isPopupOpen ? 'blur-sm' : 'rounded-md'}
                    >
                        {!isGenerationOpen && (
                            <>
                                <MindmapButtonsPanel />
                                <RoadmapButtonPanel onClick={onRoadmapOpen} />
                                <MultiNodeGeneratePanel
                                    nodes={nodes}
                                    nodeIds={selectedNodeIds}
                                    onSuccess={onGenerateMultiNodeFlashcardsSuccess}
                                />
                            </>
                        )}
                        <Controls
                            // the generation bar has the bottom of the canvas
                            position={isGenerationOpen ? 'top-right' : 'bottom-right'}
                            showInteractive={!isGenerationOpen}
                            onZoomIn={generation.stopFollowing}
                            onZoomOut={generation.stopFollowing}
                            onFitView={generation.stopFollowing}
                        />
                        <Background variant={BackgroundVariant.Dots} gap={12} size={1} />
                    </ReactFlow>

                    {generation.phase === 'running' && (
                        <MindmapDrawingBar count={generation.count} onStop={generation.stop} />
                    )}
                    {generation.phase === 'partial' && (
                        <MindmapPartialBar
                            count={generation.count}
                            error={generation.error}
                            onKeep={generation.keep}
                            onRetry={generation.retry}
                            onDiscard={generation.discard}
                        />
                    )}
                    {savedCount !== null && <MindmapSavedBar count={savedCount} />}

                    {/* Scoped Modal Overlay */}
                    {(showGenerateModal || isPopupOpen) && (
                        <div
                            className={cn(
                                'pointer-events-none absolute inset-0 flex items-center justify-center',
                                !isPopupOpen && 'hidden',
                            )}
                        >
                            <div
                                className="pointer-events-auto w-full max-w-sm rounded-lg bg-background p-6 shadow-lg"
                                onClick={(e) => e.stopPropagation()}
                            >
                                {generation.phase === 'failed' && (
                                    <MindmapFailedCard
                                        error={generation.error}
                                        onRetry={generation.retry}
                                        onCreateManually={onCreateManually}
                                    />
                                )}
                                {/* Kept while a map is generated, so that the chosen options are still there after it. */}
                                <div className={cn(!isStartPopupOpen && 'hidden')}>
                                    <h2 className="mb-2 text-lg font-semibold">{t('popupTitle')}</h2>
                                    <p className="mb-6 text-sm text-muted-foreground">
                                        {t('popupDescription')}
                                    </p>
                                    <div className="flex w-full gap-6">
                                        <div className="flex flex-1 items-center justify-center py-4">
                                            <Button variant="outline" onClick={handleManualCreation} className="w-full">
                                                {t('manualCreation')}
                                            </Button>
                                        </div>
                                        <div className="flex-1">
                                            <MindmapGenerate onGenerate={onGenerate} />
                                        </div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}
                </ResizablePanel>

                {isSheetOpen && (
                    <>
                        <ResizableHandle withHandle />
                        <ResizablePanel defaultSize={20} minSize={20}>
                            <div className="h-full overflow-y-auto">
                                <NodeDetails
                                    onClose={onNodeDetailsClose}
                                    onViewNodeFlashcardsClick={() => onFlashcardsViewOpen('browse')}
                                    onLinkNodeFlashcardsClick={() => onFlashcardsViewOpen('link')}
                                    onLearnNodeFlashcardsClick={() => onFlashcardsViewOpen('learning')}
                                    onEditNodeFlashcardsClick={() => onFlashcardsViewOpen('edit')}
                                    setIsNodeFlashcardsEditOpen={() => onFlashcardsViewOpen('edit')}
                                />
                            </div>
                        </ResizablePanel>
                    </>
                )}

                {!isSheetOpen && isNodeFlashcardsPanelOpen && (
                    <>
                        <ResizableHandle withHandle />
                        <ResizablePanel defaultSize={50} minSize={35}>
                            <div className="h-full overflow-y-auto">{showNodeFlashcardsPanel()}</div>
                        </ResizablePanel>
                    </>
                )}

                {!isSheetOpen && isRoadmapPanelOpen && (
                    <>
                        <ResizableHandle withHandle />
                        <ResizablePanel defaultSize={20} minSize={20}>
                            <Roadmap onClose={onRoadmapClose} />
                        </ResizablePanel>
                    </>
                )}
            </ResizablePanelGroup>
        </div>
    );
};

export default MindmapContent;
