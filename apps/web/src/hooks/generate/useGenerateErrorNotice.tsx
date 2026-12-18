import { useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { ToastAction } from '@/components/ui/toast';
import { toast } from '@/hooks/use-toast';
import { ROUTES } from '@/utils/constants/routes';
import { NO_PROVIDER_MESSAGE } from '@/utils/ai/providerErrors';
import { useNoProviderNotice } from './useNoProviderNotice';
import type { GenerateStreamError } from './generateStream';

/**
 * Tells the Learner why a generation failed, from the `{ message, code }` of the stream's error packet.
 * `no_provider` gets the "set up a provider" toast (`useNoProviderNotice`); `signin_required` leads to the same
 * Settings page; every other code shows a title for the code and the server's message.
 */
export function useGenerateErrorNotice() {
    const t = useTranslations('generate.stream');
    const router = useRouter();
    const notifyNoProvider = useNoProviderNotice();

    return useCallback(
        (error: GenerateStreamError) => {
            if (error.code === 'no_provider') {
                notifyNoProvider(NO_PROVIDER_MESSAGE);
                return;
            }

            toast({
                variant: 'destructive',
                title: t(`errors.${error.code}`),
                description: error.message,
                action:
                    error.code === 'signin_required' ? (
                        <ToastAction altText={t('signinAction')} onClick={() => router.push(ROUTES.SETTING_PROVIDERS)}>
                            {t('signinAction')}
                        </ToastAction>
                    ) : undefined,
            });
        },
        [t, router, notifyNoProvider],
    );
}
