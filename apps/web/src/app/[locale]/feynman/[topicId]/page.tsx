'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import useGenerateStream from '@/hooks/generate/useGenerateStream';
import useFetch from '@/hooks/useFetch';
import flashcardService from '@/services/flashcard/flashcard.service';
import LoadingPage from '@/app/loading';
import { Skeleton } from '@/components/ui/skeleton';
import { Loader2, Square } from 'lucide-react';
import DataStatus from '@/components/errors/DataStatus';
import { Button } from '@/components/ui/button';
import { FeynmanEditor } from '@/components/feynman/FeynmanEditor';
import { ActionBar } from '@/components/feynman/ActionBar';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { isNilOrEmpty, isNullOrEmpty, toNumber } from '@/utils';
import { FeynmanReviewDialog } from '@/components/feynman/ReviewedDialog';
import { IFeynmanResponseQuestion, IFeynmanReviewedResponse } from '@/components/feynman/types';
import { maxLengthExplain, minWordLength } from '@/components/feynman/config';
import { buildQuestionRequest, buildReviewRequest } from '@/components/feynman/feynmanRequests';
import { validateFeynmanQuestion, validateFeynmanReview } from '@/components/feynman/validateFeynman';
import { useFeynmanService } from './hooks/useFeynmanService';
import History from '@/components/feynman/History';
import LeftMissionPanel from '@/components/feynman/LeftMissionPanel';
import { toast } from '@/hooks/use-toast';
import { withAuth } from '@/hoc/withAuth';

const FeynmanPage = () => {
    const tCommon = useTranslations('common');
    const tFeynman = useTranslations('feynman');
    const tStream = useTranslations('generate.stream');

    const searchParams = useSearchParams();
    const params = useParams();
    const topicId = params?.topicId as string;
    const method = searchParams?.get('method');

    const [text, setText] = useState<string>('');
    const [html, setHtml] = useState<string>('');
    const [highlightedWords, setHighlightedWords] = useState<string[]>([]);
    // const [ai, setAI] = useState<FeynmanAIResponse>({ questions: [], hints: [] });
    const [review, setReview] = useState<IFeynmanReviewedResponse>();
    const [questions, setQuestions] = useState<IFeynmanResponseQuestion | null>(null);
    const [expanded, setExpanded] = useState(false);
    const [step, setStep] = useState<1 | 2>(1);
    const [history, setHistory] = useState<{ content: string; ts: number }[]>([]);
    const [openReview, setOpenReview] = useState(false);

    const { get, update, saveReview } = useFeynmanService();

    const isValidToFetchOriginDataMethod = (): boolean => {
        return !!method && !!topicId;
    };

    const {
        data: originContent,
        loading: isFetchDataOriginMethod,
        error: errorFetchDataOriginMethod,
    } = useFetch(() => handleGetOriginContent(method!), {
        shouldRun: isValidToFetchOriginDataMethod(),
        onError: () => {
            toast({
                description: tCommon('messages.readError', { name: tFeynman('messages.flashcard') }),
            });
        },
        onEmpty: () => {
            toast({
                description: tFeynman('messages.emptyOriginContent'),
            });
        },
    });

    // One stream per kind of reply. The reply is kept in this screen's state when the stream completes, so a later
    // render, a stop of the other stream or an error never takes the question away.
    const questionStream = useGenerateStream<IFeynmanResponseQuestion>({
        validateGeneratedData: validateFeynmanQuestion,
        onSuccess: (generated) => {
            setQuestions(generated);
            void handleStorageQuestion(generated);
        },
    });
    const { isGenerating: isGeneratingQuestion } = questionStream;

    const reviewStream = useGenerateStream<IFeynmanReviewedResponse>({
        validateGeneratedData: validateFeynmanReview,
        onSuccess: (generated) => {
            setReview(generated);
            setStep(2);
            setOpenReview(true);
            void handleStorageReview(generated);
        },
    });
    const { isGenerating: isGeneratingReview } = reviewStream;

    const htmlRefOlder = useRef(html);
    const textLengthRef = useRef(0);

    const textRef = useRef(text);
    const htmlRef = useRef(html);
    const questionsRef = useRef(questions);
    const reviewRef = useRef(review);
    const highlightedWordsRef = useRef<string[]>(highlightedWords);
    const stepRef = useRef(step);
    const topicIdRef = useRef(topicId);
    const methodRef = useRef(method);

    useEffect(() => {
        textRef.current = text;
    }, [text]);
    useEffect(() => {
        htmlRef.current = html;
    }, [html]);
    useEffect(() => {
        questionsRef.current = questions;
    }, [questions]);
    useEffect(() => {
        reviewRef.current = review;
    }, [review]);
    useEffect(() => {
        highlightedWordsRef.current = highlightedWords;
    }, [highlightedWords]);
    useEffect(() => {
        stepRef.current = step;
    }, [step]);
    useEffect(() => {
        topicIdRef.current = topicId;
    }, [topicId]);
    useEffect(() => {
        methodRef.current = method;
    }, [method]);

    //TODO: Calculate clarity after storage success data
    // const clarityScore = useMemo(() => {
    //     if (typeof ai.clarityScore === 'number') return ai.clarityScore;
    //     const penalty = Math.min(100, highlightedWords.length * 12);
    //     return Math.max(0, 80 - penalty);
    // }, [ai.clarityScore, highlightedWords.length]);

    const handleChange = (val: string, highlights: string[]) => {
        setText(val);
        setHighlightedWords(highlights);
    };

    const getKeysByMethod = (): string[] => {
        if (method === 'flashcard') return ['front', 'back'];
        //TODO: implement keys bind for other method learning (quiz, mindmap)
        return [];
    };

    const handleParseDataOriginToString = (keys: string[]): string => {
        const origin = originContent;

        if (typeof origin === 'string') return origin;

        if (!Array.isArray(origin) || keys.length === 0) return '';

        return origin
            ?.filter((item) => typeof item === 'object' && item !== null)
            ?.map((item) => {
                const obj = item as Record<string, string | number | null | undefined | object>;

                const lines = keys.map((key) => {
                    const val = obj[key];
                    if (isNilOrEmpty(val)) return null;
                    return `${key}: ${String(val)}`;
                });

                if (!lines.length) return null;
                return lines.join('\n');
            })
            .filter(Boolean)
            .join('\n\n');
    };

    const handleGenerateQuestion = async () => {
        await questionStream.execute(buildQuestionRequest(handleParseDataOriginToString(getKeysByMethod())));
    };

    const handleSubmitEssay = async () => {
        if (textLengthRef.current > maxLengthExplain) {
            toast({ description: tFeynman('messages.explanationTooLong', { max: maxLengthExplain }) });
            return;
        }
        const lessonText = handleParseDataOriginToString(getKeysByMethod());
        await reviewStream.execute(buildReviewRequest(text, questions, lessonText));
    };

    const handleGetOriginContentFlashcard = async () => {
        const flashcards = await flashcardService.getFlashcardsForTopic(topicId);
        return flashcards;
    };

    const handleGetOriginContent = async (method: string) => {
        switch (method) {
            case 'flashcard':
                return await handleGetOriginContentFlashcard();
            case 'quiz':
            case 'mindmap':
                // TODO: Implement quiz and mindmap fetching
                console.warn(`Method ${method} not yet implemented`);
                return null;
            default:
                console.error(`Unknown method: ${method}`);
                return null;
        }
    };

    const handleReset = () => {
        setText('');
        setHighlightedWords([]);
        setStep(1);
    };

    const handleFetchFeynmanSession = useCallback(async () => {
        if (!topicId || !method) return;

        const data = await get.fetch({ topicId: toNumber(topicId, -1), method });

        if (!data) return;

        if (data.questions && data.questions.questions.length > 0) {
            setQuestions({
                ...data.questions,
            });
        }

        if (data.review) {
            setReview(data.review);
        }

        if (data.explanationHtml && data.explanationText) {
            setHtml(data.explanationHtml);
            setText(data.explanationHtml);
            htmlRefOlder.current = data.explanationHtml;
        }

        if (data.highlightedWords) {
            setHighlightedWords(data.highlightedWords);
        }
    }, [topicId, method]);

    const handleUpdateSession = useCallback(async () => {
        if (isNullOrEmpty(topicId) || isNullOrEmpty(method) || isNullOrEmpty(text) || isNullOrEmpty(html)) return;

        await update.execute({
            method: method!,
            topicId: toNumber(topicId, -1),
            explanationHtml: html,
            explanationText: text,
            review: review,
            questions: questions ?? undefined,
            highlightedWords,
            step,
        });
    }, [topicId, method, html, text, review, questions, highlightedWords, step]);

    const saveLatestSessionOnUnmount = async () => {
        const m = methodRef.current;
        const topicIdStr = topicIdRef.current;
        const t = textRef.current;
        const h = htmlRef.current;

        if (
            isNullOrEmpty(topicIdStr) ||
            isNullOrEmpty(m) ||
            isNullOrEmpty(t) ||
            isNullOrEmpty(h) ||
            h == htmlRefOlder.current
        )
            return;

        await update.execute({
            method: m!,
            topicId: toNumber(topicIdStr as string, -1),
            explanationHtml: h!,
            explanationText: t!,
            review: reviewRef.current,
            questions: questionsRef.current ?? undefined,
            highlightedWords: highlightedWordsRef.current ?? [],
            step: stepRef.current,
        });
    };

    async function handleStorageQuestion(questions: IFeynmanResponseQuestion) {
        if (!topicId || !method) return;

        await update.execute({
            topicId: toNumber(topicId, -1),
            method,
            questions,
        });
    }

    // Saved as soon as it arrives: the Save button and the save on leaving only run when the text changes afterwards
    async function handleStorageReview(generated: IFeynmanReviewedResponse) {
        if (!topicId || !method) return;

        await saveReview.execute({
            topicId: toNumber(topicId, -1),
            method,
            review: generated,
            step: 2,
            questions: questions ?? undefined,
            explanationText: text || undefined,
            explanationHtml: html || undefined,
            highlightedWords,
        });
    }

    const isDisableSave = useMemo(() => {
        return isNullOrEmpty(html) || html == htmlRefOlder.current;
    }, [html, htmlRefOlder.current]);

    const handleSave = async () => {
        if (isDisableSave) return;
        return handleUpdateSession();
    };

    useEffect(() => {
        void handleFetchFeynmanSession();
    }, [topicId, method]);

    useEffect(() => {
        return () => {
            void saveLatestSessionOnUnmount();
        };
    }, []);

    const isDisableGetQuestionButton = useMemo(() => {
        return isGeneratingQuestion || isGeneratingReview || !!questions || !originContent;
    }, [isGeneratingQuestion, isGeneratingReview, questions, originContent]);

    const isDisableSubmitReviewButton = useMemo(() => {
        return !questions || isGeneratingQuestion || isGeneratingReview || isNullOrEmpty(text);
    }, [questions, isGeneratingQuestion, isGeneratingReview, text]);

    const isLoadingPage = useMemo(() => {
        return (
            (isFetchDataOriginMethod && !errorFetchDataOriginMethod) ||
            (get.loading && !get.error) ||
            (update.loading && !update.error)
        );
    }, [isFetchDataOriginMethod, errorFetchDataOriginMethod, get.loading, get.error, update.loading, update.error]);

    const renderGenerating = (onStop: () => void) => (
        <Card className="rounded-2xl p-4 space-y-4">
            <div className="flex items-center gap-3">
                <Loader2 className="h-5 w-5 animate-spin text-primary" />
                <p className="text-sm text-muted-foreground">{tFeynman('loadingGenerate')}</p>
            </div>
            <div className="space-y-2">
                <Skeleton className="h-4 w-5/6" />
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-4 w-4/5" />
            </div>
            <div className="flex flex-wrap gap-2 pt-2">
                <Skeleton className="h-7 w-20 rounded-full" />
                <Skeleton className="h-7 w-24 rounded-full" />
                <Skeleton className="h-7 w-16 rounded-full" />
                <Skeleton className="h-7 w-28 rounded-full" />
            </div>
            <Button variant="outline" className="rounded-2xl" onClick={onStop}>
                <Square className="mr-2 size-4" />
                {tStream('stop')}
            </Button>
        </Card>
    );

    // A failed generation says why and offers one "Try again", sent only when the Learner clicks it.
    const renderFailure = (stream: typeof questionStream) =>
        stream.status === 'error' ? (
            <DataStatus
                variant="error"
                centered={false}
                title={tStream('errorTitle')}
                description={stream.error?.message}
                action={{ label: tStream('retry'), onClick: () => void stream.retry() }}
            />
        ) : stream.status === 'stopped' ? (
            <p className="text-sm text-muted-foreground">{tFeynman('stopped')}</p>
        ) : null;

    const renderLeftSide = () => {
        if (isGeneratingQuestion) return renderGenerating(questionStream.stop);
        if (isGeneratingReview) return renderGenerating(reviewStream.stop);

        return (
            <div className="space-y-4">
                {!questions && renderFailure(questionStream)}
                {renderFailure(reviewStream)}
                <LeftMissionPanel
                    questions={questions?.questions || []}
                    hints={questions?.hints || []}
                    detectedGaps={questions?.detectedGaps}
                    expanded={expanded}
                    onToggle={() => setExpanded((s) => !s)}
                    onUseAnalogy={(hint) => setText((t) => `${t}\n\nAnalogy: ${hint}`)}
                />
            </div>
        );
    };

    if (isLoadingPage) return <LoadingPage isOverlay={true} />;

    return (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-4">
                <Card className="rounded-2xl">
                    <CardHeader></CardHeader>
                    <CardContent>
                        <FeynmanEditor
                            value={text}
                            onChange={handleChange}
                            onChangeHtml={setHtml}
                            onLengthChange={(length) => (textLengthRef.current = length)}
                            maxLength={maxLengthExplain}
                            minWordLength={minWordLength}
                        />
                    </CardContent>
                </Card>

                <ActionBar
                    step={step}
                    onSubmit={handleSubmitEssay}
                    onGetHints={handleGenerateQuestion}
                    onSave={handleSave}
                    onReset={handleReset}
                    jargonCount={highlightedWords.length}
                    isLoadingFetchQuestion={isGeneratingQuestion}
                    isReview={isGeneratingReview}
                    isDisableGetQuestion={isDisableGetQuestionButton}
                    isDisableSubmit={isDisableSubmitReviewButton}
                    isDisableSaveButton={isDisableSave}
                />

                <FeynmanReviewDialog
                    open={openReview}
                    onOpenChange={setOpenReview}
                    review={review}
                    loading={isGeneratingReview}
                    trigger={
                        <Button
                            variant="secondary"
                            size="sm"
                            disabled={!review && !isGeneratingReview}
                            onClick={() => setOpenReview(true)}
                        >
                            {tFeynman('viewReview')}
                        </Button>
                    }
                />

                <History history={history} setText={setText} />
            </div>

            {renderLeftSide()}
        </div>
    );
};

export default withAuth(FeynmanPage);
