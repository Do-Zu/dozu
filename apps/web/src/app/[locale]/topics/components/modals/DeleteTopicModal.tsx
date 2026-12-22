import { useTranslations } from 'next-intl';
import { DeleteConfirmationModal } from '@/components/modal/DeleteComfirmationModal';
import { Button } from '@/components/ui/button';
import { ITopic } from '../../types/topic.type';

export type IDeletingTopic = Pick<ITopic, 'topicId' | 'name'>;

interface Props {
    isOpen: boolean;
    setIsOpen: (value: boolean) => void;

    topic?: IDeletingTopic | null;
    handleDeleteClick: (topicId: number) => void;

    loading?: boolean;
}

export function DeleteTopicModal(props: Props) {
    // the hooks live in a component of their own, so that none of them comes after an early return
    if (!props.topic) return null;
    return <DeleteTopicModalContent {...props} topic={props.topic} />;
}

function DeleteTopicModalContent({
    isOpen,
    setIsOpen,
    topic,
    handleDeleteClick,
    loading,
}: Props & { topic: NonNullable<Props['topic']> }) {
    const tCommon = useTranslations('common');
    const tTopic = useTranslations('topic');
    const { topicId, name } = topic;
    return (
        <DeleteConfirmationModal
            title={tCommon('titles.deleteItem', { name })}
            description={tTopic('deleteConfirmation', { name })}
            body={
                <div className="flex justify-end">
                    <Button variant="destructive" onClick={() => handleDeleteClick(topicId)} disabled={loading}>
                        {loading ? tCommon('status.saving') : tCommon('actions.delete')}
                    </Button>
                </div>
            }
            isOpen={isOpen}
            setIsOpen={setIsOpen}
        />
    );
}
