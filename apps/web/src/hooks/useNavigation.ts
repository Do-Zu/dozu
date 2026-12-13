import { ROUTES } from '@/utils/constants/routes';
import { useRouter } from 'next/navigation';
import { ContentType } from '@/types/generate';

export default function useNavigation() {
    const router = useRouter();

    function navigateToTopicPage({ topicId, tab }: { topicId: number; tab?: ContentType }) {
        router.push(ROUTES.TOPIC_WORKSPACE({ topicId, tab }));
    }

    return { navigateToTopicPage };
}
