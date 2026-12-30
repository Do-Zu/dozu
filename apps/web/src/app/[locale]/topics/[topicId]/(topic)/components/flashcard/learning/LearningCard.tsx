import { useLearningOptions } from '@/app/[locale]/topics/[topicId]/(topic)/hooks/useLearningOptions';
import { IAnkiCardStatusCounts, IDueAnkiCard } from '@/app/[locale]/flashcards/types/flashcard.type';
import useActivePomodoro from '@/hooks/useActivePomodoro';
import { IAnkiRating } from '@/types/anki';
import { useTranslations } from 'next-intl';
import { useEffect } from 'react';
import Flashcard from '../Flashcard';
import flashcardHelper from '@/utils/flashcard/flashcard.helper';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Eye } from 'lucide-react';
import flashcardService from '@/services/flashcard/flashcard.service';
import { IAnkiSetting } from '@/types/anki-setting/ankiSetting.type';
import FlashcardsPanelControls from '../node/FlashcardsPanelControls';
import { cn } from '@/lib/utils';

interface Props {
    flashcard: IDueAnkiCard;
    ankiSetting: IAnkiSetting;
    shouldShowTrackingOptions: boolean;
    isFlipped: boolean;
    isAnimating: boolean;
    onFlip: () => void;
    handleRatingClick: (rating: IAnkiRating) => void;
    /** A rating is being saved: the rating options are dimmed and take no clicks. */
    isSaving?: boolean;
    flashcardStatusCounts: IAnkiCardStatusCounts;
    onClose?: () => void;
    isPanelFullscreen?: boolean;
    onPanelToggle?: () => void;
    label?: string;
}

export default function LearningCard({
    flashcard,
    ankiSetting,
    shouldShowTrackingOptions,
    isFlipped,
    isAnimating,
    onFlip,
    handleRatingClick,
    isSaving = false,
    flashcardStatusCounts,
    onClose,
    isPanelFullscreen,
    onPanelToggle,
    label,
}: Props) {
    const tFlashcard = useTranslations('flashcard.learning');

    const learningOptions = useLearningOptions();
    const ratingLabels: Record<IAnkiRating, string> = {
        [IAnkiRating.AGAIN]: tFlashcard('responseOptions.again'),
        [IAnkiRating.HARD]: tFlashcard('responseOptions.hard'),
        [IAnkiRating.GOOD]: tFlashcard('responseOptions.good'),
        [IAnkiRating.EASY]: tFlashcard('responseOptions.easy'),
    };

    useActivePomodoro();

    useEffect(() => {
        function handleKeyShortcut(event: KeyboardEvent) {
            const { key } = event;
            const keyToRating: Record<string, IAnkiRating> = {
                [IAnkiRating.AGAIN.toString()]: IAnkiRating.AGAIN,
                [IAnkiRating.HARD.toString()]: IAnkiRating.HARD,
                [IAnkiRating.GOOD.toString()]: IAnkiRating.GOOD,
                [IAnkiRating.EASY.toString()]: IAnkiRating.EASY,
            };

            if (key in keyToRating) {
                handleRatingClick(keyToRating[key]);
            }

            if (key === 'Enter' || key === ' ') {
                onFlip();
            }
        }

        window.addEventListener('keydown', handleKeyShortcut);

        return () => {
            window.removeEventListener('keydown', handleKeyShortcut);
        };
    }, [handleRatingClick, onFlip]);

    return (
        <div className="flex bg-gray-background w-full h-full">
            <div className="relative flex-1 p-5 overflow-hidden">
                <div className="relative bg-muted flex flex-col h-full items-center justify-center rounded-lg">
                    <div className="w-full flex justify-end px-4 mt-5">
                        <FlashcardsPanelControls
                            onClose={onClose}
                            isFullscreen={isPanelFullscreen}
                            onPanelToggle={onPanelToggle}
                        />
                    </div>
                    {label ? (
                        <div className="w-full max-w-xl text-center mb-4 mt-[-1rem]">
                            <span className="inline-flex items-center rounded-full border border-border bg-surface-raised px-3 py-1 text-sm font-medium text-body-foreground shadow-sm dark:border-border-strong">
                                {label}
                            </span>
                        </div>
                    ) : null}
                    <Flashcard
                        front={flashcard.front}
                        back={flashcard.back}
                        imageUrl={flashcard.imageUrl}
                        isFlipped={isFlipped}
                        isAnimating={isAnimating}
                        onClick={onFlip}
                    />
                    {shouldShowTrackingOptions ? (
                        <div
                            className={cn(
                                'grid grid-cols-12 gap-4 mt-4 w-[70%] h-[18%] mb-2',
                                isSaving && 'pointer-events-none opacity-50',
                            )}
                        >
                            {learningOptions.map((option, index) => {
                                // Get the interval list if available, otherwise the array is empty
                                const intervals = flashcardService.getNextReviewByRatings(
                                    flashcard.flashcardId,
                                    flashcard.learningState,
                                    ankiSetting,
                                );

                                // Find interval by current rating (can be undefined)
                                const found = intervals.find((i) => i.rating === option.rating);

                                // Display label: if data is missing, use a dash
                                const intervalFormatted = found
                                    ? flashcardHelper.formatInterval({
                                          nextInterval: found.interval,
                                          baseIntervalWithDeviation: found.baseIntervalWithDeviation,
                                      })
                                    : '—';

                                return (
                                    <TooltipProvider key={index}>
                                        <Tooltip>
                                            <TooltipTrigger asChild>
                                                <div
                                                    className="col-span-3 h-full flex flex-col gap-0 justify-center items-center rounded-lg p-2
                   bg-surface-raised cursor-pointer"
                                                    onClick={() => handleRatingClick(option.rating)}
                                                    aria-disabled={isSaving || !found?.interval}
                                                >
                                                    {option.icon}
                                                    <Label className="text-lg">
                                                        {ratingLabels[option.rating] ?? option.label}
                                                    </Label>
                                                    <Label className="text-sm text-foreground">
                                                        {intervalFormatted}
                                                    </Label>
                                                </div>
                                            </TooltipTrigger>
                                            <TooltipContent>
                                                {tFlashcard('keyShortcut', { key: option.rating })}
                                            </TooltipContent>
                                        </Tooltip>
                                    </TooltipProvider>
                                );
                            })}
                        </div>
                    ) : (
                        <div className="mt-4 w-[55%] flex flex-col items-center gap-3">
                            <div className="flex gap-3">
                                <TooltipProvider>
                                    {/* New */}
                                    <Tooltip>
                                        <TooltipTrigger asChild>
                                            <div className="flex items-center gap-2 px-3 py-1 rounded-full text-sm font-medium bg-info-soft text-info-soft-foreground cursor-default">
                                                <span
                                                    className="w-2 h-2 rounded-full bg-brand"
                                                    aria-hidden
                                                />
                                                <span>{flashcardStatusCounts.new}</span>
                                            </div>
                                        </TooltipTrigger>
                                        <TooltipContent side="bottom">{tFlashcard('newCards')}</TooltipContent>
                                    </Tooltip>

                                    {/* Learning */}
                                    <Tooltip>
                                        <TooltipTrigger asChild>
                                            <div className="flex items-center gap-2 px-3 py-1 rounded-full text-sm font-medium bg-destructive-soft text-destructive-soft-foreground cursor-default">
                                                <span
                                                    className="w-2 h-2 rounded-full bg-destructive dark:bg-destructive-text"
                                                    aria-hidden
                                                />
                                                <span>{flashcardStatusCounts.learning}</span>
                                            </div>
                                        </TooltipTrigger>
                                        <TooltipContent side="bottom">{tFlashcard('learningCards')}</TooltipContent>
                                    </Tooltip>

                                    {/* Review */}
                                    <Tooltip>
                                        <TooltipTrigger asChild>
                                            <div className="flex items-center gap-2 px-3 py-1 rounded-full text-sm font-medium bg-success-soft text-success-soft-foreground cursor-default">
                                                <span
                                                    className="w-2 h-2 rounded-full bg-success"
                                                    aria-hidden
                                                />
                                                <span>{flashcardStatusCounts.review}</span>
                                            </div>
                                        </TooltipTrigger>
                                        <TooltipContent side="bottom">{tFlashcard('reviewCards')}</TooltipContent>
                                    </Tooltip>
                                </TooltipProvider>
                            </div>

                            <div className="w-full flex justify-center">
                                <Button onClick={onFlip} className="flex flex-row items-center">
                                    <Eye className="w-4 h-4 mr-2" />
                                    <div>{tFlashcard('showAnswer')}</div>
                                </Button>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
