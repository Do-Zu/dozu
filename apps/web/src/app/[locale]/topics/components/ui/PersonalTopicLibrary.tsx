'use client';

import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';

import { Button } from '@/components/ui/button';
import { DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { ROUTES } from '@/utils/constants/routes';
import { Edit, Package, Plus, Search, Trash2 } from 'lucide-react';

import { useTopics } from '../../hooks/useTopics';
import { ITopic } from '../../types/topic.type';
import TopicRow from '../common/TopicRow';
import { CreateTopicModal } from '../modals/CreateTopicModal';
import { DeleteTopicModal } from '../modals/DeleteTopicModal';
import TopicDetailsModal from '../modals/TopicDetailsModal';
import { UpdateTopicModal } from '../modals/UpdateTopicModal';
import ListPackage from './ListPackage';

type TopicFilteringAction =
    | 'newest'
    | 'oldest'
    | 'title-asc'
    | 'title-desc'
    | 'flashcards-due-today';

const TABS = ['all', 'new', 'learning', 'review'] as const;
type Tab = (typeof TABS)[number];

interface Props {
    /** tells Home whether the Learner has no lesson yet, once the list has loaded */
    onEmptyChange?: (isEmpty: boolean) => void;
}

export default function PersonalTopicLibrary({ onEmptyChange }: Props) {
    const router = useRouter();
    const t = useTranslations('home.contentLibrary');
    const tCommon = useTranslations('common');
    const tTopic = useTranslations('topic');
    const [searchQuery, setSearchQuery] = useState('');
    const [sortBy, setSortBy] = useState<TopicFilteringAction>('newest');

    const [topicsFiltered, setTopicsFiltered] = useState<ITopic[]>();
    const [tab, setTab] = useState<Tab>('all');
    const [isSearching, setIsSearching] = useState(false);

    const { fetchTopics, createTopic, updateTopic, deleteTopic, showTopicDetails, selectPackage } = useTopics();

    const { topics, topicsError, topicsLoading } = fetchTopics;

    const {
        isOpen: isCreateTopicModalOpen,
        setIsOpen: setIsCreateTopicModalOpen,
        loading: createTopicLoading,
        submit: handleCreateTopicSubmit,
    } = createTopic;

    const {
        isOpen: isUpdateTopicModalOpen,
        setIsOpen: setIsUpdateTopicModalOpen,
        open: handleUpdateTopicModalOpen,
        loading: updateTopicLoading,
        submit: handleUpdateTopicSubmit,
        updatingTopic,
    } = updateTopic;

    const {
        isOpen: isDeleteTopicModalOpen,
        setIsOpen: setIsDeleteTopicModalOpen,
        open: handleDeleteTopicModalOpen,
        loading: deleteTopicLoading,
        submit: handleDeleteTopicSubmit,
        deletingTopic,
    } = deleteTopic;

    const { isOpen: isTopicDetailsModalOpen, setIsOpen: setIsTopicDetailsModalOpen, selectingTopic } = showTopicDetails;

    const {
        isOpen: isOpenListPackage,
        setIsOpen: setIsOpenListPackage,
        open: onSelectTopicForPackage,
        selectingTopic: selectingTopicForPackageModal,
    } = selectPackage;

    // how many cards the Learner's lessons hold in each state
    const counts = useMemo(() => {
        const sum = { new: 0, learning: 0, review: 0 };
        topics?.forEach(({ flashcardCounts }) => {
            sum.new += flashcardCounts?.new || 0;
            sum.learning += flashcardCounts?.learning || 0;
            sum.review += flashcardCounts?.review || 0;
        });
        return sum;
    }, [topics]);

    const hasNoTopics = topics?.length === 0;
    useEffect(() => onEmptyChange?.(hasNoTopics), [hasNoTopics, onEmptyChange]);

    useEffect(() => {
        if (!topics) {
            return;
        }

        const filterPattern = searchQuery.trim().toLowerCase();

        let baseFiltered = topics;

        if (filterPattern) {
            baseFiltered = topics.filter((topic) => {
                if (!filterPattern) return true;

                const namePattern = topic?.name?.trim().toLowerCase();
                const descriptionPattern = topic?.description?.trim()?.toLowerCase();

                return namePattern.includes(filterPattern) || descriptionPattern?.includes(filterPattern);
            });
        }

        const sorted = [...baseFiltered].sort((a, b) => {
            if (sortBy === 'title-asc') return a.name.localeCompare(b.name, 'vi');
            if (sortBy === 'title-desc') return b.name.localeCompare(a.name, 'vi');
            const ts = (d?: string | number | Date) => (d ? new Date(d).getTime() : 0);
            if (sortBy === 'newest') return ts(b.createdAt) - ts(a.createdAt);
            if (sortBy === 'oldest') return ts(a.createdAt) - ts(b.createdAt);
            if (sortBy === 'flashcards-due-today')
                return (b.flashcardCounts?.review || 0) - (a.flashcardCounts?.review || 0);
            return 0;
        });

        setTopicsFiltered(sorted);
    }, [topics, sortBy, searchQuery]);

    function handleTopicNameClick({ topicId }: ITopic) {
        router.push(ROUTES.TOPIC_WORKSPACE({ topicId }));
    }

    const handleOpenCreateModal = useCallback(() => {
        setTimeout(() => {
            setIsCreateTopicModalOpen(true);
        }, 50);
    }, []);

    // UI Section

    const menuContentInCard = (topic: ITopic) => {
        const { topicId, name, description, imageUrl } = topic;
        return (
            <DropdownMenuContent align="start" side="top" className="w-48 border-border">
                <DropdownMenuItem
                    onSelect={() => onSelectTopicForPackage(topic)}
                    className="cursor-pointer text-muted-foreground focus:text-foreground"
                >
                    <Package className="mr-2 size-4" />
                    <span>{tTopic('addPackage')}</span>
                </DropdownMenuItem>

                <DropdownMenuItem
                    onSelect={() => handleUpdateTopicModalOpen({ topicId, name, description, imageUrl })}
                    className="cursor-pointer text-muted-foreground focus:text-foreground"
                >
                    <Edit className="mr-2 size-4" />
                    <span>{tCommon('actions.edit')}</span>
                </DropdownMenuItem>

                <DropdownMenuSeparator className="bg-muted" />

                <DropdownMenuItem
                    onSelect={() => handleDeleteTopicModalOpen({ topicId, name })}
                    className="cursor-pointer text-destructive-text focus:bg-destructive-soft/50 focus:text-destructive-soft-foreground"
                >
                    <Trash2 className="mr-2 size-4" />
                    <span>{tCommon('actions.delete')}</span>
                </DropdownMenuItem>
            </DropdownMenuContent>
        );
    };

    const toggleSearch = () => {
        setIsSearching((open) => !open);
        setSearchQuery('');
    };

    const visibleTopics = topicsFiltered?.filter((topic) => tab === 'all' || (topic.flashcardCounts?.[tab] || 0) > 0);

    const handleRenderTopicsSection = () => {
        if (topicsError) {
            return <p className="py-8 text-center text-sm text-destructive-text">{t('loadError')}</p>;
        }
        if (topicsLoading || !visibleTopics) {
            return (
                <div className="space-y-3 pt-3">
                    <Skeleton className="h-14 w-full rounded-xl" />
                    <Skeleton className="h-14 w-full rounded-xl" />
                    <Skeleton className="h-14 w-full rounded-xl" />
                </div>
            );
        }
        if (visibleTopics.length === 0) {
            return (
                <p className="py-8 text-center text-sm text-muted-foreground">
                    {searchQuery ? t('noContent.searchMessage', { query: searchQuery }) : t('noContent.emptyMessage')}
                </p>
            );
        }
        return (
            <ul>
                {visibleTopics.map((topic) => (
                    <TopicRow
                        key={topic.topicId}
                        topic={topic}
                        onOpen={handleTopicNameClick}
                        menuContent={menuContentInCard}
                    />
                ))}
            </ul>
        );
    };

    const toolbar = (
        <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold tracking-tight">{t('title')}</h2>
            <div className="flex items-center gap-1">
                <Select value={sortBy} onValueChange={(value: TopicFilteringAction) => setSortBy(value)}>
                    <SelectTrigger
                        aria-label={t('sortBy')}
                        className="h-11 w-auto gap-2 rounded-xl border-0 bg-transparent text-muted-foreground"
                    >
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value="newest">{t('sortOptions.newest')}</SelectItem>
                        <SelectItem value="oldest">{t('sortOptions.oldest')}</SelectItem>
                        <SelectItem value="title-asc">{t('sortOptions.titleAsc')}</SelectItem>
                        <SelectItem value="title-desc">{t('sortOptions.titleDesc')}</SelectItem>
                        <SelectItem value="flashcards-due-today">{t('sortOptions.dueToday')}</SelectItem>
                    </SelectContent>
                </Select>
                <Button
                    variant="ghost"
                    size="icon"
                    className="size-11 rounded-xl"
                    aria-label={t('searchPlaceholder')}
                    aria-expanded={isSearching}
                    onClick={toggleSearch}
                >
                    <Search />
                </Button>
                <Button
                    variant="ghost"
                    size="icon"
                    className="size-11 rounded-xl"
                    aria-label={t('createNewContent')}
                    onClick={handleOpenCreateModal}
                >
                    <Plus />
                </Button>
            </div>
        </div>
    );

    const lessons = (
        <section className="flex flex-col">
            {toolbar}
            {isSearching && (
                <Input
                    autoFocus
                    aria-label={t('searchPlaceholder')}
                    placeholder={t('searchPlaceholder')}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="my-2 h-11 rounded-xl bg-surface-raised"
                />
            )}
            <div className="flex gap-5 border-b sm:gap-6">
                {TABS.map((key) => (
                    <button
                        key={key}
                        type="button"
                        aria-pressed={tab === key}
                        onClick={() => setTab(key)}
                        className={`flex h-11 items-center gap-1.5 whitespace-nowrap border-b-2 text-sm font-medium ${
                            tab === key
                                ? 'border-foreground text-foreground'
                                : 'border-transparent text-muted-foreground hover:text-foreground'
                        }`}
                    >
                        {t(`filters.${key}`)}
                        {key !== 'all' && <span className="font-geist text-xs">{counts[key]}</span>}
                    </button>
                ))}
            </div>
            {handleRenderTopicsSection()}
        </section>
    );

    const emptyActions = (
        <Button variant="link" className="self-center text-muted-foreground" onClick={handleOpenCreateModal}>
            {t('createEmpty')}
        </Button>
    );

    return (
        <Fragment>
            {hasNoTopics ? emptyActions : lessons}

            <ListPackage
                isOpenListPackage={isOpenListPackage}
                setIsOpenListPackage={setIsOpenListPackage}
                topic={selectingTopicForPackageModal}
            />

            <CreateTopicModal
                isOpen={isCreateTopicModalOpen}
                setIsOpen={setIsCreateTopicModalOpen}
                onSubmit={handleCreateTopicSubmit}
                loading={createTopicLoading}
            />

            <UpdateTopicModal
                isOpen={isUpdateTopicModalOpen}
                setIsOpen={setIsUpdateTopicModalOpen}
                topic={updatingTopic}
                onSubmit={handleUpdateTopicSubmit}
                loading={updateTopicLoading}
            />

            <DeleteTopicModal
                isOpen={isDeleteTopicModalOpen}
                setIsOpen={setIsDeleteTopicModalOpen}
                topic={deletingTopic}
                handleDeleteClick={handleDeleteTopicSubmit}
                loading={deleteTopicLoading}
            />

            <TopicDetailsModal
                isOpen={isTopicDetailsModalOpen}
                setIsOpen={setIsTopicDetailsModalOpen}
                topic={selectingTopic}
            />
        </Fragment>
    );
}
