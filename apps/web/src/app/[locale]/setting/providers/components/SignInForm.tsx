'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Alert, AlertDescription } from '@/components/ui/alert';
import type { ProviderPreset } from '@/constants/providerPresets';
import { getDozuBridge } from '@/lib/desktop-target';

interface SignInFormProps {
    preset: ProviderPreset;
    isSigningIn: boolean;
}

/** What a sign-in Provider asks for: nothing to type. Shows the device code when the Provider uses one. */
const SignInForm = ({ preset, isSigningIn }: SignInFormProps) => {
    const t = useTranslations('providers');
    const [code, setCode] = useState<{ userCode: string; verificationUrl: string } | null>(null);

    useEffect(() => getDozuBridge()?.signIn?.onCode(setCode), []);

    return (
        <div className="space-y-3">
            <p className="text-sm text-muted-foreground">{t(preset.docsHintKey)}</p>
            {preset.warningKey && (
                <Alert>
                    <AlertDescription>{t(preset.warningKey)}</AlertDescription>
                </Alert>
            )}
            {isSigningIn && (
                <div role="status" className="space-y-2 text-sm">
                    <p className="text-muted-foreground">{t('add.signingIn')}</p>
                    {code && (
                        <>
                            <p>{t('add.deviceCode')}</p>
                            <p className="font-mono text-2xl font-semibold tracking-widest">{code.userCode}</p>
                            <a
                                href={code.verificationUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="break-all underline"
                            >
                                {code.verificationUrl}
                            </a>
                        </>
                    )}
                </div>
            )}
        </div>
    );
};

export default SignInForm;
