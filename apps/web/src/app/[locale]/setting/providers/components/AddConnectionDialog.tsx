'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import type { ProviderPreset } from '@/constants/providerPresets';
import { toast } from '@/hooks/use-toast';
import type { ProviderActionResult } from '@/hooks/ai/useProviderConnections';
import { useSignInKinds } from '@/hooks/ai/useSignInKinds';
import { useReturnFocus } from '@/hooks/useReturnFocus';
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
import { getFirstEnabledPreset, getPresetGroups, type PresetGroup } from '@/utils/ai/presetGroups';
import { signInAndSave } from '@/utils/ai/signInAndSave';
import ApiKeyForm from './ApiKeyForm';
import ConnectionTestResultMessage from './ConnectionTestResultMessage';
import LocalAddressForm from './LocalAddressForm';
import ProviderPresetList from './ProviderPresetList';
import SignInForm from './SignInForm';
import { findPageHeading } from './focusTargets';

interface AddConnectionDialogProps {
    isOpen: boolean;
    onOpenChange: (isOpen: boolean) => void;
    /** The Provider the dialog opens on (from the empty state). Null opens on the first that can be chosen. */
    initialPreset: ProviderPreset | null;
    isApiKeyDisabled: boolean;
    hasConnections: boolean;
    onTest: (payload: TestConnectionPayload) => Promise<ConnectionTestResult>;
    onSave: (payload: CreateConnectionPayload) => Promise<ProviderActionResult<ConnectionView>>;
}

const startForm = (preset: ProviderPreset, hasConnections: boolean): ConnectionFormValues => ({
    ...createEmptyConnectionForm(preset),
    // The first connection becomes the default by itself; later ones ask.
    makeDefault: !hasConnections,
});

/**
 * Providers on the left, the chosen one's form on the right. The body is mounted only while the dialog is open, so
 * everything the Learner typed (the key included) is dropped when the dialog closes, is cancelled or has saved.
 */
const AddConnectionDialog = ({ isOpen, onOpenChange, isApiKeyDisabled, ...bodyProps }: AddConnectionDialogProps) => {
    // Asked for here, while the page is up, so the dialog opens with its list complete.
    const signInKinds = useSignInKinds();
    // The empty state's buttons are gone once the first provider is saved.
    const returnFocus = useReturnFocus(findPageHeading);

    return (
        <Dialog open={isOpen} onOpenChange={onOpenChange}>
            <DialogContent
                // The whole screen on a narrow window, a centred box from 768px.
                className="flex h-dvh max-w-none flex-col gap-0 overflow-hidden border-0 p-0 text-sm sm:rounded-none md:h-auto md:max-h-[calc(100dvh-32px)] md:w-[calc(100%-32px)] md:max-w-[760px] md:rounded-[20px] md:border [&>button]:hidden"
                {...returnFocus}
            >
                <AddConnectionDialogBody
                    groups={getPresetGroups(signInKinds, !isApiKeyDisabled)}
                    onClose={() => onOpenChange(false)}
                    {...bodyProps}
                />
            </DialogContent>
        </Dialog>
    );
};

type AddConnectionDialogBodyProps = Omit<AddConnectionDialogProps, 'isOpen' | 'onOpenChange' | 'isApiKeyDisabled'> & {
    groups: PresetGroup[];
    onClose: () => void;
};

const AddConnectionDialogBody = ({
    groups,
    initialPreset,
    hasConnections,
    onTest,
    onSave,
    onClose,
}: AddConnectionDialogBodyProps) => {
    const t = useTranslations('providers');
    const labelId = useId();
    const [preset, setPreset] = useState<ProviderPreset>(() => initialPreset ?? getFirstEnabledPreset(groups));
    const [form, setForm] = useState<ConnectionFormValues>(() => startForm(preset, hasConnections));
    const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);
    const [saveError, setSaveError] = useState<string | null>(null);
    const [isTesting, setIsTesting] = useState<boolean>(false);
    const [isSaving, setIsSaving] = useState<boolean>(false);
    // Counts the rows chosen, so that an answer for an earlier one is not shown under another.
    const choiceRef = useRef<number>(0);

    const isBusy = isTesting || isSaving;
    const isSignIn = preset.authMode === 'sign-in';
    const isComplete = isConnectionFormComplete(preset, form);

    // Closing the dialog while the browser is open stops the sign-in. Does nothing when none is running.
    useEffect(
        () => () => {
            // An answer still on its way has no form to be shown in any more.
            choiceRef.current += 1;
            void getDozuBridge()?.signIn?.cancel();
        },
        [],
    );

    const changeForm = (changes: Partial<ConnectionFormValues>) => {
        setForm((current) => ({ ...current, ...changes }));
        // A result belongs to the values that were tested.
        setTestResult(null);
        setSaveError(null);
    };

    const choosePreset = (chosen: ProviderPreset) => {
        if (chosen.id === preset.id) return;
        choiceRef.current += 1;
        if (isSignIn && isSaving) void getDozuBridge()?.signIn?.cancel();
        setPreset(chosen);
        setForm(startForm(chosen, hasConnections));
        setTestResult(null);
        setSaveError(null);
        setIsTesting(false);
        setIsSaving(false);
    };

    const announceSaved = (connection: ConnectionView) =>
        toast({ description: t('add.saved', { provider: connection.label }), className: 'rounded-2xl' });

    /** A save that failed after its form was left: nowhere to show it but a toast. */
    const announceNotSaved = (message: string) =>
        toast({
            title: preset.displayName,
            description: t('add.saveFailed', { message }),
            variant: 'destructive',
            className: 'rounded-2xl',
        });

    const handleTest = async () => {
        const choice = choiceRef.current;
        setIsTesting(true);
        setTestResult(null);
        setSaveError(null);
        const result = await onTest(buildTestPayload(preset, form));
        if (choice !== choiceRef.current) return;
        setTestResult(result);
        setIsTesting(false);
    };

    const handleSignIn = async () => {
        const bridge = getDozuBridge()?.signIn;
        if (!bridge) return;
        const choice = choiceRef.current;
        setIsSaving(true);
        setSaveError(null);
        const outcome = await signInAndSave(bridge, preset, form, onSave);

        // A sign-in that finished is announced even after the Learner moved on: the connection exists.
        if (outcome.ok) announceSaved(outcome.connection);
        if (choice !== choiceRef.current) {
            if (!outcome.ok && outcome.step === 'save') announceNotSaved(outcome.message);
            return;
        }
        setIsSaving(false);

        if (outcome.ok) onClose();
        else if (outcome.step === 'save') setSaveError(t('add.saveFailed', { message: outcome.message }));
        else if (outcome.error === 'unavailable') setSaveError(t('add.signInUnavailable'));
        else if (outcome.error !== 'cancelled') {
            setSaveError(
                outcome.message ? t('add.signInFailedWith', { message: outcome.message }) : t('add.signInFailed'),
            );
        }
    };

    const handleSave = async () => {
        const choice = choiceRef.current;
        setIsSaving(true);
        setSaveError(null);
        const result = await onSave(buildConnectionPayload(preset, form));
        // The dialog was closed while it saved.
        if (choice !== choiceRef.current) {
            if (result.ok) announceSaved(result.value);
            else announceNotSaved(result.error.message);
            return;
        }
        setIsSaving(false);

        if (result.ok) {
            announceSaved(result.value);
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

    return (
        <>
            <div className="flex items-start gap-3 border-b px-4 pb-4 pt-5 md:px-6">
                <DialogHeader className="flex-1 space-y-1 text-left">
                    <DialogTitle>{t('add.title')}</DialogTitle>
                    <DialogDescription>{t('add.chooseDescription')}</DialogDescription>
                </DialogHeader>
                <DialogClose asChild>
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-9 shrink-0 rounded-[10px]"
                        aria-label={t('panel.close')}
                    >
                        <X aria-hidden="true" />
                    </Button>
                </DialogClose>
            </div>

            <form
                className="flex min-h-0 flex-1 flex-col md:flex-initial"
                onSubmit={(event) => {
                    event.preventDefault();
                    if (isComplete && !isBusy) void (isSignIn ? handleSignIn() : handleSave());
                }}
            >
                {/* The list sits over the form on a narrow window, beside it from 768px. */}
                <div className="flex min-h-0 flex-1 flex-col md:h-[560px] md:flex-initial md:flex-row">
                    <ProviderPresetList
                        groups={groups}
                        selectedId={preset.id}
                        isLocked={isSaving && !isSignIn}
                        onChoose={choosePreset}
                        className="h-[200px] shrink-0 overflow-y-auto border-b px-3 py-4 md:h-auto md:w-64 md:border-b-0 md:border-r"
                    />

                    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3.5 overflow-y-auto p-4 md:px-6">
                        <div>
                            <h3 className="text-base font-semibold">{preset.displayName}</h3>
                            <p className="text-sm-compact text-muted-foreground">
                                {t('add.formDescription', { provider: preset.displayName })}
                            </p>
                        </div>

                        <div className="space-y-1.5">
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
                            <SignInForm key={preset.id} preset={preset} isSigningIn={isSaving} />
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
                            <div className="flex items-center gap-2.5">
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
                            <p role="alert" className="text-destructive-soft-foreground">
                                {saveError}
                            </p>
                        )}
                    </div>
                </div>

                <div className="flex flex-wrap justify-end gap-2 border-t px-4 py-3.5 md:px-6">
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
            </form>
        </>
    );
};

export default AddConnectionDialog;
