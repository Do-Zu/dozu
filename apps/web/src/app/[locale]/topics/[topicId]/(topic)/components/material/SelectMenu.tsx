'use client';

import { useEffect, useState, useRef, RefObject, memo, useMemo, CSSProperties } from 'react';
import { useTopicWorkspace } from '../../context/TopicWorkspaceContext';
import useSelectMenu from '../../hooks/useSelectMenu';
import { useStuck } from '../../hooks/useStuck';
import type { PagePiece } from '../../utils/boardPassage.utils';
import { pagePiecesOfRange } from '../../utils/pdfSelection.utils';
import { isFromSelectMenu } from '../../utils/selectMenu.utils';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { LifeBuoy } from 'lucide-react';
import { useTranslations } from 'next-intl';

interface Props {
    refNode: RefObject<HTMLDivElement>;
}

interface Position {
    left: number;
    top: number;
    width: number;
    height: number;
}

type State = 'idle' | 'selecting' | 'selected';
type SelectionDirection = 'forward' | 'backward';
const selectMenuWidth = 200;
const selectMenuHeight = 30;

const SelectMenu = ({ refNode }: Props) => {
    const {
        selectingContentText: selectingText,
        setSelectingContentText: setSelectingText,
        setSelectionContentTimestamp,
    } = useTopicWorkspace();
    const [position, setPosition] = useState<Position>();
    const [state, setState] = useState<State>();
    /** The start times of the transcript lines the selection begins and ends in. */
    const [lines, setLines] = useState<{ from: number | null; to: number | null }>({ from: null, to: null });
    // the pages a selection in a PDF touches, with its words on each
    const [pieces, setPieces] = useState<PagePiece[]>([]);
    const tBoard = useTranslations('lessonBoard');
    const stuck = useStuck();
    const menuRef = useRef<HTMLDivElement>(null);

    function getSelectionDirection(selection: Selection): SelectionDirection {
        if (selection.rangeCount === 0) return 'forward';
        const range = selection.getRangeAt(0);
        if (range.startContainer !== selection.anchorNode) return 'backward';
        return selection.anchorOffset < selection.focusOffset ? 'forward' : 'backward';
    }

    useEffect(() => {
        function onSelectStart(event: Event) {
            // selecting text in the menu's own dialog would otherwise remove the menu, and the dialog with it
            if (isFromSelectMenu(event.target, menuRef.current)) return;
            setState('selecting');
            setSelectingText('');
        }

        function onMouseUp(event: MouseEvent) {
            if (isFromSelectMenu(event.target, menuRef.current)) return;
            const node = refNode?.current;
            const selection = document.getSelection();
            const anchorNode = selection?.anchorNode;
            const text = selection?.toString();

            if (!selection || !node) return;
            if (!anchorNode || !node.contains(anchorNode)) return;

            if (!text) {
                setState('idle');
                setSelectingText('');
                setSelectionContentTimestamp(null);
                return;
            }

            // Traverse DOM upward from a node to find its [data-start-time] segment
            const startTimeOf = (from: Node | null): number | null => {
                let traverseNode: Node | null = from;
                while (traverseNode && traverseNode !== node) {
                    if (traverseNode instanceof HTMLElement && traverseNode.hasAttribute('data-start-time')) {
                        const parsed = parseFloat(traverseNode.getAttribute('data-start-time') ?? '');
                        return isNaN(parsed) ? null : parsed;
                    }
                    traverseNode = traverseNode.parentElement;
                }
                return null;
            };
            const capturedStartTime = startTimeOf(anchorNode);
            setSelectionContentTimestamp(capturedStartTime);
            setLines({ from: capturedStartTime, to: startTimeOf(selection.focusNode) });
            setPieces(pagePiecesOfRange(document, selection.getRangeAt(0)));

            setState('selected');
            setSelectingText(text);

            const selectionRange = selection.getRangeAt(0);
            const clientRect = selectionRange.getBoundingClientRect();
            const direction = getSelectionDirection(selection);
            const top = direction === 'forward' ? clientRect.bottom : clientRect.top;

            setPosition({
                left: clientRect?.left,
                top: top - (selectMenuHeight + 30),
                width: clientRect.width,
                height: clientRect.height,
            });
        }

        document.addEventListener('selectstart', onSelectStart);
        document.addEventListener('mouseup', onMouseUp);
        return () => {
            document.removeEventListener('selectstart', onSelectStart);
            document.removeEventListener('mouseup', onMouseUp);
        };
    }, [refNode, setSelectingText, setSelectionContentTimestamp]);

    const { generateFlashcards, generateQuiz, addToNote } = useSelectMenu();

    const styleForYoutubeSegment: CSSProperties = useMemo(
        () => ({
            transform: `translate3d(${position?.left}px, ${position?.top}px, 0)`,
            minWidth: `${selectMenuWidth}px`,
            minHeight: `${selectMenuHeight}px`,
            position: 'absolute',
            top: 0,
            left: 0,
            zIndex: 50,
        }),
        [position],
    );

    if (!selectingText || !position || state !== 'selected') {
        return <></>;
    }

    return (
        <div
            ref={menuRef}
            className={cn(
                'flex flex-row gap-2 rounded-lg border border-border bg-popover/95 p-2 shadow-lg backdrop-blur-sm',
                // a fourth action makes the bar too wide for a narrow window: it takes a second row instead
                stuck && 'max-w-[26rem] flex-wrap',
            )}
            style={styleForYoutubeSegment}
        >
            {generateFlashcards}
            {generateQuiz}
            {addToNote}
            {stuck && (
                <Button
                    variant="ghost"
                    className="flex items-center gap-2 rounded-md px-3 py-2 hover:bg-accent"
                    // the press must not clear the selection before it is read
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                        stuck.onSelection(selectingText, lines.from, lines.to, pieces);
                        document.getSelection()?.removeAllRanges();
                        setSelectingText('');
                        setState('idle');
                    }}
                >
                    <LifeBuoy className="size-4" />
                    {tBoard('stuckOnThis')}
                </Button>
            )}
        </div>
    );
};

export default memo(SelectMenu);
