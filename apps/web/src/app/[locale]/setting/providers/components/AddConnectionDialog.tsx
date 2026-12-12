'use client';

import { useEffect, useId, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import type { ProviderPreset } from '@/constants/providerPresets';
import { toast } from '@/hooks/use-toast';
import type { ProviderActionResult } from '@/hooks/ai/useProviderConnections';
import { getDozuBridge } from '@/lib/desktop-target';
import type {
    ConnectionTestResult,
    ConnectionView,
    CreateConnectionPayload,
    TestConnectionPayload,
} from '@/types/ai/providerConnection';
import {
    buildConnectionPayload,
    buildTestPayload,
    createEmptyConnectionForm,
    isConnectionFormComplete,
    type ConnectionFormValues,
} from '@/utils/ai/buildConnectionPayload';
import { signInAndSave } from '@/utils/ai/signInAndSave';
import ApiKeyForm from './ApiKeyForm';
import ConnectionTestResultMessage from './ConnectionTestResultMessage';
import LocalAddressForm from './LocalAddressForm';
import PlanNotice from './PlanNotice';
import ProviderPresetPicker from './ProviderPresetPicker';
import SignInForm from './SignInForm';

interface AddConnectionDialogProps {
    isOpen: boolean;
    onOpenChange: (isOpen: boolean) => void;
    /** Opens straight on the form of this preset (from the empty state). Null starts at the provider list. */
    initialPreset: ProviderPreset | null;
    isApiKeyDisabled: boolean;
    hasConnections: boolean;
    onTest: (payload: TestConnectionPayload) => Promise<ConnectionTestResult>;
    onSave: (payload: CreateConnectionPayload) => Promise<ProviderActionResult<ConnectionView>>;
}

const EMPTY_FORM: ConnectionFormValues = { label: '', baseUrl: '', apiKey: '', makeDefault: false };

const startForm = (preset: ProviderPreset, hasConnections: boolean): ConnectionFormValues => ({
    ...createEmptyConnectionForm(preset),
    // The first connection becomes the default by itself; later ones ask.
    makeDefault: !hasConnections,
});

/**
 * Step 1 picks a Provider, step 2 asks for its key or address, or signs in. The body is mounted only while the dialog is open,
 * so everything the Learner typed (the key included) is dropped when the dialog closes, is cancelled or has saved.
 */
const AddConnectionDialog = ({ isOpen, onOpenChange, ...bodyProps }: AddConnectionDialogProps) => {
    return (
        <Dialog open={isOpen} onOpenChange={onOpenChange}>
            <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
                <AddConnectionDialogBody onClose={() => onOpenChange(false)} {...bodyProps} />
            </DialogContent>
        </Dialog>
    );
};

type AddConnectionDialogBodyProps = Omit<AddConnectionDialogProps, 'isOpen' | 'onOpenChange'> & {
    onClose: () => void;
};

const AddConnectionDialogBody = ({
    initialPreset,
    isApiKeyDisabled,
    hasConnections,
    onTest,
    onSave,
    onClose,
}: AddConnectionDialogBodyProps) => {
    const t = useTranslations('providers');
    const labelId = useId();
    const [preset, setPreset] = useState<ProviderPreset | null>(initialPreset);
    const [form, setForm] = useState<ConnectionFormValues>(() =>
        initialPreset ? startForm(initialPreset, hasConnections) : EMPTY_FORM,
    );
    const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);
    const [saveError, setSaveError] = useState<string | null>(null);
    const [isTesting, setIsTesting] = useState<boolean>(false);
    const [isSaving, setIsSaving] = useState<boolean>(false);
    const [isNoticeShown, setIsNoticeShown] = useState<boolean>(false);

    const isBusy = isTesting || isSaving;
    const isSignIn = preset?.authMode === 'sign-in';

    // Closing the dialog while the browser is open stops the sign-in. Does nothing when none is running.
    useEffect(() => () => void getDozuBridge()?.signIn?.cancel(), []);

    const changeForm = (changes: Partial<ConnectionFormValues>) => {
        setForm((current) => ({ ...current, ...changes }));
        // A result belongs to the values that were tested.
        setTestResult(null);
        setSaveError(null);
    };

    const choosePreset = (chosen: ProviderPreset) => {
        setPreset(chosen);
        setForm(startForm(chosen, hasConnections));
        setTestResult(null);
        setSaveError(null);
    };

    const goBack = () => {
        setPreset(null);
        setForm(EMPTY_FORM);
        setTestResult(null);
        setSaveError(null);
    };

    const handleTest = async () => {
        if (!preset) return;
        setIsTesting(true);
        setTestResult(null);
        setSaveError(null);
        setTestResult(await onTest(buildTestPayload(preset, form)));
        setIsTesting(false);
    };

    const handleSignIn = async () => {
        const bridge = getDozuBridge()?.signIn;
        if (!preset || !bridge) return;
        setIsSaving(true);
        setSaveError(null);
        const outcome = await signInAndSave(bridge, preset, form, onSave);
        setIsSaving(false);

        if (outcome.ok) {
            toast({ description: t('add.saved', { provider: outcome.connection.label }) });
            if (preset.planNotice) setIsNoticeShown(true);
            else onClose();
            return;
        }

        if (outcome.step === 'save') setSaveError(t('add.saveFailed', { message: outcome.message }));
        else if (outcome.error === 'unavailable') setSaveError(t('add.signInUnavailable'));
        else if (outcome.error !== 'cancelled') {
            setSaveError(
                outcome.message ? t('add.signInFailedWith', { message: outcome.message }) : t('add.signInFailed'),
            );
        }
    };

    const handleSave = async () => {
        if (!preset) return;
        setIsSaving(true);
        setSaveError(null);
        const result = await onSave(buildConnectionPayload(preset, form));
        setIsSaving(false);

        if (result.ok) {
            toast({ description: t('add.saved', { provider: result.value.label }) });
            onClose();
            return;
        }

        const { message, status, secretStorageUnavailable } = result.error;
        setSaveError(
            secretStorageUnavailable || status === 503
                ? t('add.secretStorageUnavailable')
                : t('add.saveFailed', { message }),
        );
    };

    if (!preset) {
        return (
            <>
                <DialogHeader>
                    <DialogTitle>{t('add.title')}</DialogTitle>
                    <DialogDescription>{t('add.chooseDescription')}</DialogDescription>
                </DialogHeader>
                <ProviderPresetPicker onChoose={choosePreset} isApiKeyDisabled={isApiKeyDisabled} />
            </>
        );
    }

    if (isNoticeShown) return <PlanNotice preset={preset} onDone={onClose} />;

    const isComplete = isConnectionFormComplete(preset, form);

    return (
        <form
            className="space-y-4"
            onSubmit={(event) => {
                event.preventDefault();
                if (isComplete && !isBusy) void (isSignIn ? handleSignIn() : handleSave());
            }}
        >
            <DialogHeader>
                <DialogTitle>{t('add.title')}</DialogTitle>
                <DialogDescription>{t('add.formDescription', { provider: preset.displayName })}</DialogDescription>
            </DialogHeader>

            <div className="space-y-2">
                <Label htmlFor={labelId}>{t('add.label')}</Label>
                <Input
                    id={labelId}
                    value={form.label}
                    onChange={(event) => changeForm({ label: event.target.value })}
                    placeholder={t('add.labelPlaceholder', { provider: preset.displayName })}
                    disabled={isBusy}
                />
            </div>

            {isSignIn ? (
                <SignInForm preset={preset} isSigningIn={isSaving} />
            ) : preset.authMode === 'api-key' ? (
                <ApiKeyForm
                    preset={preset}
                    apiKey={form.apiKey}
                    onApiKeyChange={(apiKey) => changeForm({ apiKey })}
                    disabled={isBusy}
                />
            ) : (
                <LocalAddressForm
                    preset={preset}
                    baseUrl={form.baseUrl}
                    apiKey={form.apiKey}
                    onBaseUrlChange={(baseUrl) => changeForm({ baseUrl })}
                    onApiKeyChange={(apiKey) => changeForm({ apiKey })}
                    disabled={isBusy}
                />
            )}

            {hasConnections && (
                <div className="flex items-center gap-2">
                    <Switch
                        id={`${labelId}-default`}
                        checked={form.makeDefault}
                        onCheckedChange={(makeDefault) => changeForm({ makeDefault })}
                        disabled={isBusy}
                    />
                    <Label htmlFor={`${labelId}-default`}>{t('add.makeDefault')}</Label>
                </div>
            )}

            {testResult && <ConnectionTestResultMessage result={testResult} showModels />}
            {saveError && (
                <p role="alert" className="text-sm text-destructive">
                    {saveError}
                </p>
            )}

            <DialogFooter className="gap-2 sm:justify-between">
                <Button type="button" variant="ghost" onClick={goBack} disabled={isBusy}>
                    {t('add.back')}
                </Button>
                <div className="flex flex-col-reverse gap-2 sm:flex-row">
                    {isSignIn && isSaving ? (
                        <Button type="button" variant="outline" onClick={() => void getDozuBridge()?.signIn?.cancel()}>
                            {t('add.cancelSignIn')}
                        </Button>
                    ) : (
                        <Button type="button" variant="outline" onClick={onClose} disabled={isSaving}>
                            {t('add.cancel')}
                        </Button>
                    )}
                    {!isSignIn && (
                        <Button
                            type="button"
                            variant="secondary"
                            onClick={() => void handleTest()}
                            disabled={!isComplete || isBusy}
                        >
                            {isTesting ? t('add.testing') : t('add.test')}
                        </Button>
                    )}
                    <Button type="submit" disabled={!isComplete || isBusy}>
                        {isSignIn
                            ? t('add.signIn', { provider: preset.displayName })
                            : isSaving
                              ? t('add.saving')
                              : t('add.save')}
                    </Button>
                </div>
            </DialogFooter>
        </form>
    );
};

export default AddConnectionDialog;
