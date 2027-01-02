import {
    IAnkiCardReviewed,
    IBatchFlashcardsInTopicResult,
    IDueAnkiCard,
    IFlashcard,
} from '@/app/[locale]/flashcards/types/flashcard.type';
import { ITopic } from '../../../types/topic.type';
import React, {
    createContext,
    Dispatch,
    MutableRefObject,
    ReactNode,
    SetStateAction,
    useCallback,
    useContext,
    useMemo,
    useRef,
    useState,
} from 'react';
import { IAnkiSetting } from '@/types/anki-setting/ankiSetting.type';
import { EnumLearningMaterial, TopicWorkspaceTabValue } from '../types';
import useFlashCardWorkSpace, { IResponseFlashCardGenerate } from '../hooks/useFlashCardWorkSpace';
import useGamesWorkSpace, { GameType } from '../hooks/useGamesWorkSpace';
import { useSearchParams } from 'next/navigation';
import { ILearningMaterial } from '../service/learningMaterial.service';
import { METHOD_LEARNING } from '@/utils/constants/method';
import usePdfMaterial from '../hooks/usePdfMaterial';
import { INote, IContentReference, ContentReferenceType } from '../types/note.type';
import useNoteWorkspace from '../hooks/useNoteWorkspace';
import { FlashcardTab } from '../components/flashcard/FlashcardContent';
import { useMindMapContext } from '@/app/[locale]/mindmap/context/MindMapContext';
import { AppEdge, AppNode } from '@/types/mindmap/mindmap.type';
import { FitView } from '@xyflow/react';
import { PdfPageText } from '@/hooks/usePdfReader';
import useMediaPlayer from '../hooks/media/useMediaPlayer';
import MediaPlayerController from '../media/core/MediaPlayerController';
import pdfMaterialUtils from '../utils/material/pdfMaterial.utils';
import mediaMaterialUtils from '../utils/material/mediaMaterial.utils';

export type TypeTopicId = number;

export type QuizStartIntent = 'due';

interface ContextType {
    tab: TopicWorkspaceTabValue;
    topicId: TypeTopicId;
    topic: ITopic | null;
    flashcards: IFlashcard[] | null;
    learningFlashcards: IDueAnkiCard[] | null;
    ankiSettings: { settings: IAnkiSetting[]; activeSettingId: number } | null;
    learningMaterial: ILearningMaterial | null;
    isPdfViewerFullscreen: boolean;
    pageNumber: number;
    contentTextOrigin: MutableRefObject<string>;

    setTab: Dispatch<SetStateAction<TopicWorkspaceTabValue>>;
    /**
     * Set by the Overview "Today" panel to start a quiz of due questions as soon as the Quiz tab mounts. The Quiz
     * tab clears it when it picks it up. The quiz state lives inside the Quiz tab, which unmounts when inactive.
     */
    pendingQuizStart: QuizStartIntent | null;
    setPendingQuizStart: Dispatch<SetStateAction<QuizStartIntent | null>>;
    setTopicId: (topicId: TypeTopicId) => void;
    setTopic: Dispatch<SetStateAction<ITopic | null>>;
    setFlashcards: Dispatch<SetStateAction<IFlashcard[] | null>>;
    setLearningFlashcards: Dispatch<SetStateAction<IDueAnkiCard[] | null>>;
    setAnkiSettings: Dispatch<SetStateAction<{ settings: IAnkiSetting[]; activeSettingId: number } | null>>;

    onReviewCard: (args: {
        currentCard: IDueAnkiCard;
        reviewedCard: IAnkiCardReviewed | null;
    }) => IDueAnkiCard[] | null;

    generatingFlashcards: IResponseFlashCardGenerate[] | null;
    setGeneratingFlashcards: Dispatch<SetStateAction<IResponseFlashCardGenerate[] | null>>;
    flashcardTab: FlashcardTab;
    setFlashcardTab: Dispatch<SetStateAction<FlashcardTab>>;

    selectedGame: GameType;
    selectGame: (game: GameType) => void;
    resetGame: () => void;

    setIsPdfViewerFullscreen: Dispatch<SetStateAction<boolean>>;
    setLearningMaterial: Dispatch<SetStateAction<ILearningMaterial | null>>;
    setPageNumber: (page: number) => void;

    note: INote | null;
    setNote: Dispatch<SetStateAction<INote | null>>;
    /** What is typed in the note and not saved yet; null when there is nothing. */
    noteDraft: string | null;
    setNoteDraft: Dispatch<SetStateAction<string | null>>;

    selectingContentText: string;
    setSelectingContentText: Dispatch<SetStateAction<string>>;

    isFlashcardTabLoading: boolean;
    flashcardTabError: string | null;
    refetchFlashcards: () => Promise<void>;
    refetchLearningFlashcards: () => Promise<void>;
    refetchAnkiSetting: () => Promise<void>;
    onBatchFlashcardsSuccess: (data: IBatchFlashcardsInTopicResult) => void;
    onCreateFlashcardsSuccess: (data: IFlashcard[]) => void;

    isLearningContentFullscreen: boolean;
    setIsLearningContentFullscreen: Dispatch<SetStateAction<boolean>>;

    //mindmap
    isLoading: boolean;
    nodes: AppNode[];
    edges: AppEdge[];
    setNodes: (nodes: AppNode[] | ((nodes: AppNode[]) => AppNode[])) => void;
    setEdges: (edges: AppEdge[] | ((edges: AppEdge[]) => AppEdge[])) => void;
    onNodesChange: (changes: unknown) => void;
    onEdgesChange: (changes: unknown) => void;
    saveMindmap: (options?: { quiet?: boolean }) => Promise<boolean>;
    hasInitialized: boolean;
    fitView: FitView;
    setIsNodeSheetOpen: (open: boolean) => void;

    // pdf
    pdfPageTexts: MutableRefObject<PdfPageText[]>;
    totalPages: number | null;
    setTotalPages: Dispatch<SetStateAction<number | null>>;

    // media
    registerPlayer: (controller: MediaPlayerController) => void;
    play: () => void;
    pause: () => void;
    seekTo: (seconds: number) => void;
    /** Jumps and stays paused: the whiteboard leaves the video where it paused. */
    seekToPaused: (seconds: number) => void;

    /** Picture-in-Picture Learning Mode: the note floats over the lesson page, whichever tab is open. */
    isPipMode: boolean;
    setIsPipMode: Dispatch<SetStateAction<boolean>>;

    // for all types of material
    getLearningMaterialContent: (args: { start: number; end: number }) => string;

    // reference tracking
    getContentReference: () => IContentReference | null;
    getCurrentPosition: () => number | null;
    setSelectionContentTimestamp: (timestamp: number | null) => void;
}

const TopicWorkspaceContext = createContext<ContextType | null>(null);

interface IProviderProps {
    topicIdInit: TypeTopicId;
    children: ReactNode;
}

const DEFAULT_TAB = 'overview';

const ALLOWED_TABS: TopicWorkspaceTabValue[] = [DEFAULT_TAB, ...Object.values(METHOD_LEARNING)];

export function TopicWorkspaceProvider({ children, topicIdInit }: IProviderProps) {
    const searchParams = useSearchParams();

    const activeTab = useMemo(() => {
        const raw = searchParams?.get('tab') as TopicWorkspaceTabValue;
        return ALLOWED_TABS.includes(raw) ? raw : DEFAULT_TAB;
    }, [searchParams]);

    const [tab, setTab] = useState<TopicWorkspaceTabValue>(activeTab);
    const [pendingQuizStart, setPendingQuizStart] = useState<QuizStartIntent | null>(null);

    const [topic, setTopic] = useState<ITopic | null>(null);
    const [learningMaterial, setLearningMaterial] = useState<ILearningMaterial | null>(null);

    const topicIdRef = useRef<TypeTopicId>(topicIdInit);

    const contentTextOrigin = useRef<string>('');
    const [selectingContentText, setSelectingContentText] = useState<string>('');

    const [isLearningContentFullscreen, setIsLearningContentFullscreen] = useState<boolean>(false);
    const {
        totalPages,
        setTotalPages,
        pdfPageTexts,
        isPdfViewerFullscreen,
        pageNumber,
        setIsPdfViewerFullscreen,
        setPageNumber,
    } = usePdfMaterial();
    const { registerPlayer, play, pause, seekTo, seekToPaused, controllerRef } = useMediaPlayer();
    const [isPipMode, setIsPipMode] = useState<boolean>(false);

    const selectionContentTimestampRef = useRef<number | null>(null);
    const setSelectionContentTimestamp = useCallback((timestamp: number | null) => {
        selectionContentTimestampRef.current = timestamp;
    }, []);

    const {
        flashcards,
        learningFlashcards,
        ankiSettings,
        setFlashcards,
        setLearningFlashcards,
        setAnkiSettings,
        onReviewCard,
        generatingFlashcards,
        setGeneratingFlashcards,
        flashcardTab,
        setFlashcardTab,
        isFlashcardTabLoading,
        flashcardTabError,
        refetchFlashcards,
        refetchLearningFlashcards,
        refetchAnkiSetting,
        onBatchFlashcardsSuccess,
        onCreateFlashcardsSuccess,
    } = useFlashCardWorkSpace({ topicId: topicIdRef.current, currentTab: tab });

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
        setIsNodeSheetOpen,
    } = useMindMapContext();

    const { selectedGame, selectGame, resetGame } = useGamesWorkSpace();

    const { note, setNote, noteDraft, setNoteDraft } = useNoteWorkspace();

    const setTopicId = useCallback((topicIdArg: TypeTopicId) => {
        topicIdRef.current = topicIdArg;
    }, []);

    function getLearningMaterialContent({ start, end }: { start: number; end: number }) {
        if (start > end) throw new Error('Start section must not exceed end section.');
        if (learningMaterial?.type === EnumLearningMaterial.file) {
            return pdfMaterialUtils.getPdfContent({ pageTexts: pdfPageTexts.current, start, end });
        }
        if (
            learningMaterial?.type === EnumLearningMaterial.youtube ||
            learningMaterial?.type === EnumLearningMaterial.media
        ) {
            return mediaMaterialUtils.getMediaContent({
                segments: learningMaterial.content,
                start,
                end,
            });
        }
        throw new Error('Document type is not supported yet.');
    }

    const getContentReference = useCallback((): IContentReference | null => {
        if (!learningMaterial) return null;

        const reference: IContentReference = {
            type: learningMaterial.type as ContentReferenceType,
        };

        if (learningMaterial.type === EnumLearningMaterial.youtube) {
            // Prefer the transcript segment's startTime captured at selection time
            const timestamp = selectionContentTimestampRef.current ?? controllerRef.current?.getCurrentTime() ?? 0;
            reference.timestamp = Math.floor(timestamp);
            reference.videoId = learningMaterial.videoId;
        } else if (learningMaterial.type === EnumLearningMaterial.file) {
            reference.page = pageNumber;
        } else if (learningMaterial.type === EnumLearningMaterial.media) {
            const timestamp = selectionContentTimestampRef.current ?? controllerRef.current?.getCurrentTime() ?? 0;
            reference.timestamp = Math.floor(timestamp);
        }

        return reference;
    }, [learningMaterial, pageNumber, controllerRef]);

    const getCurrentPosition = useCallback((): number | null => {
        if (!learningMaterial) return null;

        if (
            learningMaterial.type === EnumLearningMaterial.youtube ||
            learningMaterial.type === EnumLearningMaterial.media
        ) {
            // Get current time from media player
            return controllerRef.current?.getCurrentTime() ?? null;
        }
        if (learningMaterial.type === EnumLearningMaterial.file) {
            return pageNumber;
        }

        return null;
    }, [learningMaterial, pageNumber, controllerRef]);

    const value = useMemo(
        () => ({
            tab,
            topicId: topicIdRef.current,
            topic,
            flashcards,
            learningFlashcards,
            ankiSettings,
            isPdfViewerFullscreen,
            contentTextOrigin,
            learningMaterial,
            pageNumber,
            setTab,
            pendingQuizStart,
            setPendingQuizStart,
            setTopicId,
            setTopic,
            setFlashcards,
            setLearningFlashcards,
            onReviewCard,
            setAnkiSettings,
            setIsPdfViewerFullscreen,
            setLearningMaterial,
            setPageNumber,
            generatingFlashcards,
            setGeneratingFlashcards,
            flashcardTab,
            setFlashcardTab,
            selectedGame,
            selectGame,
            resetGame,
            note,
            setNote,
            noteDraft,
            setNoteDraft,
            selectingContentText,
            setSelectingContentText,
            isFlashcardTabLoading,
            flashcardTabError,
            refetchFlashcards,
            refetchLearningFlashcards,
            refetchAnkiSetting,
            onBatchFlashcardsSuccess,
            onCreateFlashcardsSuccess,
            isLearningContentFullscreen,
            setIsLearningContentFullscreen,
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
            setIsNodeSheetOpen,
            pdfPageTexts,
            totalPages,
            setTotalPages,
            registerPlayer,
            play,
            pause,
            seekTo,
            seekToPaused,
            isPipMode,
            setIsPipMode,
            getLearningMaterialContent,
            getContentReference,
            getCurrentPosition,
            setSelectionContentTimestamp,
        }),
        [
            tab,
            pendingQuizStart,
            topic,
            flashcards,
            learningFlashcards,
            ankiSettings,
            isPdfViewerFullscreen,
            learningMaterial,
            pageNumber,
            generatingFlashcards,
            flashcardTab,
            selectedGame,
            selectGame,
            resetGame,
            note,
            noteDraft,
            selectingContentText,
            isFlashcardTabLoading,
            flashcardTabError,
            refetchFlashcards,
            refetchLearningFlashcards,
            refetchAnkiSetting,
            onBatchFlashcardsSuccess,
            onCreateFlashcardsSuccess,
            isLearningContentFullscreen,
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
            setIsNodeSheetOpen,
            totalPages,
            registerPlayer,
            play,
            pause,
            seekTo,
            seekToPaused,
            isPipMode,
            getLearningMaterialContent,
            getContentReference,
            getCurrentPosition,
        ],
    );

    return <TopicWorkspaceContext.Provider value={value}>{children}</TopicWorkspaceContext.Provider>;
}

export function useTopicWorkspace() {
    const context = useContext(TopicWorkspaceContext);
    if (!context) {
        throw new Error('useTopicWorkspace must be used inside <TopicWorkspaceProvider>');
    }
    return context;
}
