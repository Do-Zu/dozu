import topicService, { ICreateTopicPayload, IUpdateTopicPayload } from '@/services/topic/topic.service';
import { ITopic } from '../types/topic.type';
import useFetch from '@/hooks/useFetch';
import { useCreateTopic } from './useCreateTopic';
import { useUpdateTopic } from './useUpdateTopic';
import { useDeleteTopic } from './useDeleteTopic';
import { useTopicDetails } from './useTopicDetails';
import toastHelper from '@/utils/toast.helper';
import { useTranslations } from 'next-intl';
import { useSelectPackageForTopic } from './useSelectPackageForTopic';

export function useTopics() {
    // ----- FETCH -----
    const fetchFn = () => topicService.getTopics();
    const {
        data: topics,
        setData: setTopics,
        error: topicsError,
        loading: topicsLoading,
    } = useFetch<ITopic[]>(fetchFn);

    // ----- CREATE -----
    const createFn = (payload: ICreateTopicPayload) => topicService.createTopic(payload);
    const createTopic = useCreateTopic({ setTopics, createFn });

    // ----- UPDATE -----
    const updateFn = (payload: IUpdateTopicPayload) => topicService.updateTopic(payload);

    const updateTopic = useUpdateTopic({ setTopics, updateFn });

    // ----- DELETE -----
    const deleteFn = (payload: number) => topicService.deleteTopic(payload);
    const deleteTopic = useDeleteTopic({ setTopics, deleteFn });

    // ----- DISPLAY TOPIC DETAILS -----
    const showTopicDetails = useTopicDetails();

    //----SELECT PACKAGE FOR TOPIC ///

    const selectPackage = useSelectPackageForTopic();

    return {
        fetchTopics: { topics, topicsError, topicsLoading },
        createTopic,
        updateTopic,
        deleteTopic,
        showTopicDetails,
        selectPackage,
    };
}

export function useValidateTopic() {
    const tCommon = useTranslations('common');

    return (topic: ICreateTopicPayload | IUpdateTopicPayload): boolean => {
        if (!topic.name) {
            toastHelper.showErrorMessage(tCommon('validation.required', { name: tCommon('labels.name') }));
            return false;
        }
        return true;
    };
}
