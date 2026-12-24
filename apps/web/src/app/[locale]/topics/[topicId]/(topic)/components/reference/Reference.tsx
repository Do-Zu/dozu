'use client';

import { memo, ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import usePost from '@/hooks/usePost';
import { embeddingService, IQuerySimilarity } from '../../service/embedding.service';
import { useTopicWorkspace } from '../../context/TopicWorkspaceContext';
import { compareIgnoreCapitalization, formatSeconds, isEmpty, safeDestructure, toNumber, truncate } from '@/utils';
import { EnumLearningMaterial, IReturnItemQuery, MetaDataFileContent, MetaDataYoutubeContent } from '../../types';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Modal } from '@/components/modal/Modal';
import { Button } from '@/components/ui/button';
import DataStatus from '@/components/errors/DataStatus';
import { toast } from '@/hooks/use-toast';

interface IRenderReferenceByLearningMaterial {
    type: string;
    component: ({ references }: { references: IReturnItemQuery[] }) => ReactNode;
}

interface IProps {
    content: string;
    triggerClassName?: string;
    children?: ReactNode;
    className?: string;
    customerBodyComponents?: IRenderReferenceByLearningMaterial[];
    onAfterTrigger?: () => void;
    onBeforeTrigger?: () => void;
}

const getSimilarityStyles = (s?: number) => {
    if (s == null) {
        return {
            card: 'border-border bg-muted/70',
            badge: 'bg-muted text-body-foreground',
        };
    }

    if (s < 0.4) {
        return {
            card: 'border-destructive/30 bg-destructive-soft',
            badge: 'bg-destructive/10 text-destructive-soft-foreground border border-destructive/30',
        };
    }

    if (s >= 0.4 && s <= 0.5) {
        return {
            card: 'border-warning/30 bg-warning-soft/70',
            badge: 'bg-warning/10 text-warning-soft-foreground border border-warning/30',
        };
    }

    if (s > 0.5 && s <= 0.65) {
        return {
            card: 'border-info-border bg-info-soft/50',
            badge: 'bg-brand/10 text-info-soft-foreground border border-info-border/70',
        };
    }

    return {
        card: 'border-success/30 bg-success-soft/70',
        badge: 'bg-success/10 text-success-soft-foreground border border-success/30',
    };
};

const formatSimilarity = (similarity?: number) => {
    if (similarity === undefined || similarity === null) return '--';
    return `${(similarity * 100).toFixed(1)}%`;
};

const DEFAULT_TYPE_EMBEDDING_MAPPING = 'text';

const Reference = ({
    onBeforeTrigger,
    onAfterTrigger,
    customerBodyComponents,
    content,
    triggerClassName = '',
    className,
    children,
}: IProps) => {
    const t = useTranslations('topic.reference');
    const { learningMaterial } = useTopicWorkspace();

    const params = useParams();
    const topicIdRaw = params?.topicId;
    const topicId =
        typeof topicIdRaw === 'string' ? Number(topicIdRaw) : Array.isArray(topicIdRaw) ? Number(topicIdRaw[0]) : NaN;

    const [open, setOpen] = useState(false);
    const [isShowMore, setIsShowMore] = useState(false);

    const [queried, setQueried] = useState(false);

    const {
        data: results,
        error,
        loading,
        execute,
        reset,
    } = usePost<IQuerySimilarity, IReturnItemQuery[]>(
        async (payload) => await embeddingService.queryTopSimilarity(payload),
        'POST',
        {
            onMessageSuccess() {
                setQueried(true);
            },
        },
    );

    // Map learning material type to supported embedding input type
    const mapEmbeddingType = (
        t?: string,
    ): typeof DEFAULT_TYPE_EMBEDDING_MAPPING | EnumLearningMaterial.file | EnumLearningMaterial.youtube => {
        if (t === EnumLearningMaterial.youtube) return EnumLearningMaterial.youtube;
        if (t === EnumLearningMaterial.file) return EnumLearningMaterial.file;
        return DEFAULT_TYPE_EMBEDDING_MAPPING;
    };

    const fetchData = useCallback(async () => {
        if (!content || !topicId || isNaN(topicId)) return;

        try {
            await execute({
                type: mapEmbeddingType(learningMaterial?.type),
                query: content,
                topicId,
            });
        } catch (error) {
            if (process.env.NODE_ENV === 'development') {
                console.log(error);
            }
        }
    }, [content, topicId, learningMaterial?.type]);

    useEffect(() => {
        if (content && queried) {
            setQueried(false);
        }
    }, [content]);

    useEffect(() => {
        setQueried(false);
        setOpen(false);
        setIsShowMore(false);
        if (reset) reset();
    }, [content, reset]);

    if (!topicId || isNaN(topicId)) {
        return <DataStatus variant="empty" />;
    }

    const trigger = children ? (
        <span className="inline-block cursor-pointer">{children}</span>
    ) : (
        <button
            type="button"
            className={`mt-3 text-xs underline decoration-dashed decoration-neutral-400 hover:text-primary transition-colors ${triggerClassName}`}
            onClick={fetchData}
        >
            {t('trigger')}
        </button>
    );

    const triggerShowMore = (
        <button
            type="button"
            className={`mt-2 text-xs underline decoration-dashed decoration-neutral-400 hover:text-primary transition-colors ${triggerClassName}`}
            onClick={() => {
                setIsShowMore(true);
                setOpen(true);
            }}
        >
            {t('more')}
        </button>
    );

    // Modal body with its own scroll container to prevent layout overflow
    const Body = (
        <div className="mt-4">
            <div className="p-3 rounded-sm border border-border bg-muted text-foreground/90">
                <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">{content}</p>
            </div>

            {loading && (
                <div className="flex justify-center py-10">
                    <div className="animate-spin h-6 w-6 rounded-full border-2 border-border-strong border-t-transparent" />
                </div>
            )}

            {error && !loading && (
                <div className="mt-4 p-4 rounded-sm border border-destructive/30 bg-destructive-soft/50">
                    <p className="text-sm text-destructive-text mb-2">{error}</p>
                    <button
                        onClick={() => fetchData()}
                        className="text-xs px-2 py-1 rounded-sm bg-destructive text-white hover:bg-destructive/90"
                    >
                        {t('retry')}
                    </button>
                </div>
            )}

            {!loading && !error && results?.length === 0 && queried && (
                <p className="mt-4 text-sm text-muted-foreground">{t('noResults')}</p>
            )}

            <ScrollArea>
                <div className="mt-4 max-h-[62vh] pr-1 space-y-4 bg-background/50 rounded-md p-4">
                    {!loading &&
                        !error &&
                        results?.map((item) => (
                            <ReferenceItem
                                key={item.embeddingId}
                                item={item}
                                isShowMore={true}
                                onClose={() => {
                                    setOpen(false);
                                    setIsShowMore(false);
                                }}
                                triggerShowMore={triggerShowMore}
                            />
                        ))}
                </div>
            </ScrollArea>
        </div>
    );

    const Footer = <div className="flex w-full justify-end gap-2"></div>;

    const Cancel = (
        <Button onClick={() => setOpen(false)} className="text-xs px-3 py-1.5 rounded-sm ">
            {t('close')}
        </Button>
    );

    if (!results) {
        return trigger;
    }

    if (!isShowMore && isEmpty(results)) return <DataStatus variant="empty" />;

    if (!isShowMore) {
        const highestResultSuggest = results[0];

        if (learningMaterial?.type === EnumLearningMaterial.file) {
            const customComponent = customerBodyComponents?.find((item) =>
                compareIgnoreCapitalization(item.type, EnumLearningMaterial.file),
            );

            if (!customComponent)
                return (
                    <div className="mt-4">
                        <FileReferenceItem
                            item={highestResultSuggest}
                            isShowMore={isShowMore}
                            onClose={() => {}}
                            triggerShowMore={triggerShowMore}
                        />
                    </div>
                );

            const { component } = safeDestructure(customComponent);
            return component({ references: results });
        } else if (learningMaterial?.type === EnumLearningMaterial.youtube) {
            const customComponent = customerBodyComponents?.find((item) =>
                compareIgnoreCapitalization(item.type, EnumLearningMaterial.youtube),
            );

            if (!customComponent)
                return (
                    <div className="mt-4">
                        <YouTubeReferenceItem
                            item={highestResultSuggest}
                            isShowMore={isShowMore}
                            onClose={() => {}}
                            triggerShowMore={triggerShowMore}
                        />
                    </div>
                );

            const { component } = safeDestructure(customComponent);
            return component({ references: results });
        }

        return <DataStatus variant="error" title={t('contentTypeInvalid')} />;
    }

    return (
        <Modal
            isOpen={open}
            setIsOpen={() => {
                setOpen((prev) => !prev);
                setIsShowMore((prev) => !prev);
            }}
            trigger={trigger}
            title={t('modalTitle')}
            description={null}
            body={Body}
            footer={Footer}
            cancel={Cancel}
            contentStyle={`w-[92vw] max-w-[960px] md:max-w-[1000px] lg:max-w-[1100px] max-h-[88vh] p-5 ${className}`}
        />
    );
};

export default memo(Reference);

interface ReferenceItemProps {
    triggerShowMore: ReactNode;
    item: IReturnItemQuery;
    isShowMore: boolean;
    onClose: () => void;
}

const ReferenceItem = memo(function ReferenceItem({ item, isShowMore = true, onClose, triggerShowMore }: ReferenceItemProps) {
    const { learningMaterial } = useTopicWorkspace();

    if (learningMaterial?.type === EnumLearningMaterial.file) {
        return (
            <FileReferenceItem
                item={item}
                isShowMore={isShowMore}
                onClose={onClose}
                triggerShowMore={triggerShowMore}
            />
        );
    } else if (learningMaterial?.type === EnumLearningMaterial.youtube) {
        return (
            <YouTubeReferenceItem
                item={item}
                isShowMore={isShowMore}
                onClose={onClose}
                triggerShowMore={triggerShowMore}
            />
        );
    }

    return <DataStatus variant="empty" />;
});

function YouTubeReferenceItem({ item, isShowMore, onClose, triggerShowMore }: ReferenceItemProps) {
    const t = useTranslations('topic.reference');
    const { seekTo } = useTopicWorkspace();
    const [expanded, setExpanded] = useState(false);

    const { similarity } = safeDestructure(item);

    const similarityStyles = getSimilarityStyles(similarity);

    const rawContent =
        typeof item.originContent?.content === 'string'
            ? item.originContent.content
            : JSON.stringify(item.originContent?.content);

    const defaultLengthConcat = 100;

    const displayText = expanded ? rawContent : truncate(rawContent, defaultLengthConcat);

    const { startTime } = safeDestructure(item?.metadata as MetaDataYoutubeContent, {
        startTime: -1,
    });

    const timestamp = startTime >= 0 ? formatSeconds(startTime) : 'N/A';

    const handleReferenceOriginContent = () => {
        onClose();

        const seconds = toNumber(startTime);

        if (seconds !== null && seconds != undefined && seconds >= 0) {
            seekTo(seconds);
        }
    };

    if (!isShowMore) {
        return (
            <div className="px-2 relative">
                <div className={`rounded-lg p-4 transition-colors ${similarityStyles.card}`}>
                    <div className="">
                        <div className="flex-shrink-0">
                            <p className="text-sm text-foreground leading-relaxed hover:opacity-80">
                                {displayText}
                            </p>
                        </div>

                        <div className="flex-1">
                            <div className="">
                                <span
                                    className={`text-[10px] px-2 py-0.5 rounded-full shadow-sm ${similarityStyles.badge}`}
                                >
                                    similarity: {formatSimilarity(similarity)}
                                </span>
                            </div>
                            {timestamp && (
                                <span
                                    className="inline-block mt-2 text-xs px-2 py-1 rounded-sm bg-info-soft/80 text-info-soft-foreground cursor-pointer hover:bg-info-soft"
                                    title={t('startTime')}
                                    onClick={handleReferenceOriginContent}
                                >
                                    {timestamp}
                                </span>
                            )}
                        </div>
                    </div>
                    {triggerShowMore}
                </div>
            </div>
        );
    }

    return (
        <div
            className={`relative rounded-xl border bg-card text-card-foreground p-5 md:p-6 shadow-sm transition-colors ${similarityStyles.card}`}
        >
            {/* similarity score badge */}
            <div className="absolute right-4 top-3">
                <span className={`text-2xs px-2.5 py-0.5 rounded-full shadow-sm ${similarityStyles.badge}`}>
                    similarity: {formatSimilarity(similarity)}
                </span>
            </div>

            <div className="px-2">
                <div className="rounded-lg p-4 border border-transparent/0">
                    <div className="flex gap-3">
                        <div className="flex-shrink-0">
                            <svg
                                className="w-5 h-5 text-link"
                                fill="currentColor"
                                viewBox="0 0 20 20"
                            >
                                <path
                                    fillRule="evenodd"
                                    d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z"
                                    clipRule="evenodd"
                                />
                            </svg>
                        </div>
                        <div className="flex-1">
                            <p className="text-sm text-foreground leading-relaxed hover:opacity-80">
                                {displayText}
                            </p>

                            {rawContent.length > defaultLengthConcat && (
                                <div className="mt-2">
                                    <button
                                        onClick={() => setExpanded((e) => !e)}
                                        className="text-xs underline decoration-dotted text-link hover:text-link/80"
                                    >
                                        {expanded ? t('showLess') : t('showMore')}
                                    </button>
                                </div>
                            )}

                            {timestamp && (
                                <span
                                    className="inline-block mt-2 text-xs px-2 py-1 rounded-sm bg-info-soft/80 text-info-soft-foreground cursor-pointer hover:bg-info-soft"
                                    title={t('startTime')}
                                    onClick={handleReferenceOriginContent}
                                >
                                    {timestamp}
                                </span>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {triggerShowMore}
        </div>
    );
}

function FileReferenceItem({ item, isShowMore, onClose, triggerShowMore }: ReferenceItemProps) {
    const t = useTranslations('topic.reference');
    const { setPageNumber } = useTopicWorkspace();

    const { similarity } = safeDestructure(item);

    const similarityStyles = getSimilarityStyles(similarity);

    const { pageNumber } = safeDestructure(item?.metadata as MetaDataFileContent, {
        pageNumber: -1,
    });

    const handleReferenceOriginContent = () => {
        onClose();
        if (pageNumber > 0) {
            setPageNumber(pageNumber);
        } else {
            toast({
                description: t('pageInvalid'),
            });
        }
    };

    if (!isShowMore) {
        return (
            <div>
                <button
                    type="button"
                    onClick={handleReferenceOriginContent}
                    className={`relative inline-flex flex-col items-center justify-center rounded-xl px-5 py-3 shadow-sm transition-all duration-150 hover:shadow-md hover:-translate-y-[1px] ${similarityStyles.card}`}
                >
                    {pageNumber > 0 && (
                        <span
                            className="mt-1 text-sm md:text-md font-semibold text-foreground/60 dark:text-foreground tracking-tight"
                            title={t('pageNumberTitle')}
                        >
                            {t('page', { pageNumber })}
                        </span>
                    )}

                    <span
                        className={`mt-5 px-3 py-0.5 text-2xs leading-none rounded-full shadow-sm border ${similarityStyles.badge}`}
                    >
                        similarity: {formatSimilarity(similarity)}
                    </span>

                    {triggerShowMore}
                </button>
            </div>
        );
    }

    return (
        <div
            className={`relative rounded-xl border bg-card text-card-foreground p-5 md:p-6 shadow-sm transition-colors ${similarityStyles.card}`}
        >
            {/* similarity badge */}
            <div className="absolute right-4 top-3">
                <span className={`text-2xs px-2.5 py-0.5 rounded-full shadow-sm ${similarityStyles.badge}`}>
                    similarity {formatSimilarity(similarity)}
                </span>
            </div>

            <div className="px-2">
                <div className="text-center">
                    <div
                        className="flex flex-col items-center gap-3 cursor-pointer hover:opacity-80"
                        onClick={handleReferenceOriginContent}
                    >
                        {pageNumber > 0 && (
                            <span
                                className="text-sm px-3 py-1.5 rounded-full bg-foreground/5 text-body-foreground dark:bg-foreground/10 font-medium"
                                title={t('pageNumberTitle')}
                            >
                                {t('page', { pageNumber })}
                            </span>
                        )}
                    </div>
                </div>
            </div>

            <div className="mt-4 flex items-center justify-between">
                <div className="flex items-center gap-2">
                    <span className="text-[10px] px-2 py-1 rounded-sm bg-foreground/5 border border-border text-muted-foreground">
                        {item.contentType}
                    </span>
                </div>
            </div>
        </div>
    );
}
