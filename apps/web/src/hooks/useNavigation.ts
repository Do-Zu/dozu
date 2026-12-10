import { ROUTES } from '@/utils/constants/routes';
import { useRouter } from 'next/navigation';
import { ContentType } from '@/app/[locale]/generate/components/ContentGenerationPreview';

export default function useNavigation() {
    const router = useRouter();

    function navigateToTopicPage({ topicId, tab }: { topicId: number; tab?: ContentType }) {
        router.push(ROUTES.TOPIC_WORKSPACE({ topicId, tab }));
    }

    return { navigateToTopicPage };
}
