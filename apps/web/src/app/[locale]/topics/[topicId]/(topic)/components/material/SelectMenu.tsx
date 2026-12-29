'use client';

import { useEffect, useState, useRef, RefObject, memo } from 'react';
import { useTopicWorkspace } from '../../context/TopicWorkspaceContext';
import useSelectMenu, { selectMenuRowClass } from '../../hooks/useSelectMenu';
import { useStuck } from '../../hooks/useStuck';
import type { PagePiece } from '../../utils/boardPassage.utils';
import { pagePiecesOfRange } from '../../utils/pdfSelection.utils';
import { isFromSelectMenu, placeSelectMenu, visibleBounds } from '../../utils/selectMenu.utils';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { LifeBuoy } from 'lucide-react';
import { useTranslations } from 'next-intl';

interface Props {
    refNode: RefObject<HTMLDivElement>;
}

/** The selected text the menu belongs to, and the side of it the Learner finished on. */
interface Anchor {
    range: Range;
    prefer: 'above' | 'below';
}

type State = 'idle' | 'selecting' | 'selected';
type SelectionDirection = 'forward' | 'backward';

const SelectMenu = ({ refNode }: Props) => {
    const {
        selectingContentText: selectingText,
        setSelectingContentText: setSelectingText,
        setSelectionContentTimestamp,
    } = useTopicWorkspace();
    const [anchor, setAnchor] = useState<Anchor>();
    const [state, setState] = useState<State>();
    /** The start times of the transcript lines the selection begins and ends in. */
    const [lines, setLines] = useState<{ from: number | null; to: number | null }>({ from: null, to: null });
    // the pages a selection in a PDF touches, with its words on each
    const [pieces, setPieces] = useState<PagePiece[]>([]);
    const tBoard = useTranslations('lessonBoard');
    const tMenu = useTranslations('generate.selectMenu');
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

            setAnchor({
                // a copy of its own: the page's selection moves into the menu's dialog while that is open
                range: selection.getRangeAt(0).cloneRange(),
                prefer: getSelectionDirection(selection) === 'forward' ? 'below' : 'above',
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

    const isOpen = !!selectingText && !!anchor && state === 'selected';

    // Placed from the menu's real size, and again whenever the text moves or the menu changes height. The style is
    // written to the element so that following a scrolling transcript renders nothing. Not a layout effect: the
    // transcript hands its node over again on each render, after this component's layout effects have run.
    useEffect(() => {
        const menu = menuRef.current;
        const node = refNode.current;
        if (!isOpen || !menu || !node) return;
        const panel = node.closest('[data-panel]') ?? document.documentElement;

        function place() {
            if (!menu || !node || !anchor) return;
            const text = anchor.range.getBoundingClientRect();
            const bounds = visibleBounds(panel.getBoundingClientRect(), {
                width: document.documentElement.clientWidth,
                height: document.documentElement.clientHeight,
            });
            // scrolled out of sight, or no longer on the page: there is nothing to sit next to
            const list = node.getBoundingClientRect();
            const inSight =
                text.height > 0 &&
                text.bottom > Math.max(bounds.top, list.top) &&
                text.top < Math.min(bounds.bottom, list.bottom);
            menu.style.visibility = inSight ? 'visible' : 'hidden';
            if (!inSight) return;

            const size = { width: menu.offsetWidth, height: menu.scrollHeight + menu.offsetHeight - menu.clientHeight };
            const spot = placeSelectMenu(text, size, bounds, anchor.prefer);
            menu.style.maxHeight = spot.maxHeight === undefined ? '' : `${spot.maxHeight}px`;
            menu.style.overflowY = spot.maxHeight === undefined ? '' : 'auto';
            menu.style.left = `${spot.left}px`;
            menu.style.top = `${spot.top}px`;
            // an ancestor that is transformed makes "fixed" count from itself instead of the window: take that back out
            const drawn = menu.getBoundingClientRect();
            menu.style.left = `${2 * spot.left - drawn.left}px`;
            menu.style.top = `${2 * spot.top - drawn.top}px`;
        }

        place();
        const resized = new ResizeObserver(place);
        resized.observe(menu);
        resized.observe(panel);
        // captured, because the scrolling element is inside the panel and scroll events do not bubble
        document.addEventListener('scroll', place, true);
        window.addEventListener('resize', place);
        return () => {
            resized.disconnect();
            document.removeEventListener('scroll', place, true);
            window.removeEventListener('resize', place);
        };
    }, [isOpen, anchor, refNode]);

    if (!isOpen) {
        return <></>;
    }

    return (
        <div
            ref={menuRef}
            role="toolbar"
            aria-orientation="vertical"
            aria-label={tMenu('label')}
            // a press on the menu must not clear the selection; presses in its dialog reach here too and are left alone
            onMouseDown={(event) => {
                if (event.currentTarget.contains(event.target as Node)) event.preventDefault();
            }}
            className="fixed z-50 flex w-[232px] flex-col gap-0.5 rounded-xl border border-border-strong bg-popover p-1 text-popover-foreground shadow-[0_10px_30px_rgba(15,23,42,.16)] dark:shadow-[0_10px_30px_rgba(0,0,0,.6)]"
            // not shown before it has been placed
            style={{ visibility: 'hidden' }}
        >
            {generateFlashcards}
            {generateQuiz}
            {addToNote}
            {stuck && (
                <>
                    <div aria-hidden className="my-0.5 h-px shrink-0 bg-border" />
                    <Button
                        variant="ghost"
                        className={cn(selectMenuRowClass, 'text-info-soft-foreground hover:text-info-soft-foreground')}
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
                </>
            )}
        </div>
    );
};

export default memo(SelectMenu);
