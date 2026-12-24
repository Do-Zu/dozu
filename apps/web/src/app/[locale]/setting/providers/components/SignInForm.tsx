'use client';

import { useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { ProviderPreset } from '@/constants/providerPresets';
import { getDozuBridge } from '@/lib/desktop-target';
import PresetNotes from './PresetNotes';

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
        <div className="space-y-3.5">
            <PresetNotes preset={preset} />
            {isSigningIn && (
                <div role="status" className="space-y-2 rounded-2xl border px-4 py-3.5">
                    <p className="text-muted-foreground">{t('add.signingIn')}</p>
                    {code && (
                        <>
                            <p className="text-sm-compact">{t('add.deviceCode')}</p>
                            <p className="font-mono text-[28px] font-semibold tracking-[0.12em]">{code.userCode}</p>
                            <a
                                href={code.verificationUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="block break-all underline"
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
