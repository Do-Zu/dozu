import { useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ToastAction } from '@/components/ui/toast';
import { toast } from '@/hooks/use-toast';
import { ROUTES } from '@/utils/constants/routes';
import { isNoProviderMessage } from '@/utils/ai/providerErrors';

/**
 * Generate requests fail with "No AI provider is set up" until the Learner connects a Provider.
 * `notifyIfNoProvider(message)` shows a toast that leads to Settings > AI Providers and returns true when the
 * message is that error, so the caller can skip its generic error toast. Returns false for any other message.
 */
export function useNoProviderNotice() {
    const t = useTranslations('providers.noProviderToast');
    const router = useRouter();

    return useCallback(
        (message: unknown): boolean => {
            if (!isNoProviderMessage(message)) return false;

            toast({
                title: t('title'),
                description: t('description'),
                action: (
                    <ToastAction altText={t('action')} onClick={() => router.push(ROUTES.SETTING_PROVIDERS)}>
                        {t('action')}
                    </ToastAction>
                ),
            });
            return true;
        },
        [t, router],
    );
}
