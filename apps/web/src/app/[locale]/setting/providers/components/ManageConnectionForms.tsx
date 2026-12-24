'use client';

import { useId, useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { ProviderActionResult } from '@/hooks/ai/useProviderConnections';
import type { ConnectionView, UpdateConnectionPayload } from '@/types/ai/providerConnection';
import { buildUpdatePayload, canSaveAddress, canSaveName } from '@/utils/ai/buildConnectionPayload';
import type { ProviderRequestError } from '@/utils/ai/providerErrors';

export type UpdateConnection = (
    connectionId: string,
    payload: UpdateConnectionPayload,
) => Promise<ProviderActionResult<ConnectionView>>;

interface ConnectionFormProps {
    connection: ConnectionView;
    onUpdate: UpdateConnection;
}

interface EditFormProps extends ConnectionFormProps {
    /** True when the Learner asked for this form while the panel was already open. */
    autoFocus: boolean;
    onCancel: () => void;
    onSaved: () => void;
}

/** Why a save failed, in the Learner's words. */
export const getSaveErrorText = (t: ReturnType<typeof useTranslations<'providers'>>, error: ProviderRequestError) =>
    error.secretStorageUnavailable
        ? t('add.secretStorageUnavailable')
        : t('add.saveFailed', { message: error.message });

/** Saving one change: whether it is under way, and why the last try failed. */
const useSaveConnection = ({ connection, onUpdate }: ConnectionFormProps) => {
    const t = useTranslations('providers');
    const [isSaving, setIsSaving] = useState<boolean>(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);

    const save = async (payload: UpdateConnectionPayload): Promise<boolean> => {
        setIsSaving(true);
        setErrorMessage(null);
        const result = await onUpdate(connection.id, payload);
        setIsSaving(false);

        if (!result.ok) setErrorMessage(getSaveErrorText(t, result.error));
        return result.ok;
    };

    return { isSaving, errorMessage, save };
};

const SaveError = ({ message }: { message: string | null }) =>
    message ? (
        <p role="alert" className="mt-2 text-sm-compact text-destructive-soft-foreground">
            {message}
        </p>
    ) : null;

/** The connection's name, saved on its own. */
export const NameForm = ({ connection, onUpdate }: ConnectionFormProps) => {
    const t = useTranslations('providers');
    const id = useId();
    const [name, setName] = useState<string>(connection.label);
    const { isSaving, errorMessage, save } = useSaveConnection({ connection, onUpdate });
    const canSave = !isSaving && canSaveName(connection, name);

    const handleSubmit = (event: FormEvent) => {
        event.preventDefault();
        if (canSave) void save(buildUpdatePayload(connection, { label: name }));
    };

    return (
        <form onSubmit={handleSubmit}>
            <Label htmlFor={id}>{t('add.label')}</Label>
            <div className="mt-1.5 flex gap-2">
                {/* The Local Service accepts a name of up to 100 characters. */}
                <Input id={id} value={name} maxLength={100} onChange={(event) => setName(event.target.value)} />
                <Button type="submit" variant="outline" disabled={!canSave}>
                    {isSaving ? t('add.saving') : t('add.save')}
                </Button>
            </div>
            <SaveError message={errorMessage} />
        </form>
    );
};

const FormButtons = ({ isSaving, canSave, onCancel }: { isSaving: boolean; canSave: boolean; onCancel: () => void }) => {
    const t = useTranslations('providers');

    return (
        <div className="mt-2.5 flex justify-end gap-2">
            <Button
                type="button"
                variant="ghost"
                size="sm"
                className="rounded-3xl"
                disabled={isSaving}
                onClick={onCancel}
            >
                {t('add.cancel')}
            </Button>
            <Button type="submit" size="sm" className="rounded-3xl" disabled={!canSave}>
                {isSaving ? t('add.saving') : t('add.save')}
            </Button>
        </div>
    );
};

/** A new key for the connection. The Local Service tests it before it stores it. */
export const ReplaceKeyForm = ({ connection, onUpdate, autoFocus, onCancel, onSaved }: EditFormProps) => {
    const t = useTranslations('providers');
    const [apiKey, setApiKey] = useState<string>('');
    const { isSaving, errorMessage, save } = useSaveConnection({ connection, onUpdate });
    const canSave = !isSaving && apiKey.trim().length > 0;

    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault();
        if (canSave && (await save(buildUpdatePayload(connection, { apiKey })))) onSaved();
    };

    return (
        <form onSubmit={(event) => void handleSubmit(event)}>
            <Input
                type="password"
                value={apiKey}
                onChange={(event) => setApiKey(event.target.value)}
                aria-label={t('add.apiKey')}
                placeholder={t('add.apiKeyPlaceholder')}
                autoComplete="off"
                autoFocus={autoFocus}
                // A panel that opens on this form focuses it itself: see useReturnFocus.
                data-autofocus={autoFocus ? undefined : true}
            />
            <p className="mt-1.5 text-xs text-muted-foreground">{t('panel.keyHelp')}</p>
            <SaveError message={errorMessage} />
            <FormButtons isSaving={isSaving} canSave={canSave} onCancel={onCancel} />
        </form>
    );
};

/** A new address for a local runner, with its key if it needs one. */
export const EditAddressForm = ({ connection, onUpdate, autoFocus, onCancel, onSaved }: EditFormProps) => {
    const t = useTranslations('providers');
    const keyId = useId();
    const [baseUrl, setBaseUrl] = useState<string>(connection.baseUrl ?? '');
    const [apiKey, setApiKey] = useState<string>('');
    const { isSaving, errorMessage, save } = useSaveConnection({ connection, onUpdate });
    const canSave = !isSaving && canSaveAddress(connection, baseUrl, apiKey);

    const handleSubmit = async (event: FormEvent) => {
        event.preventDefault();
        if (canSave && (await save(buildUpdatePayload(connection, { baseUrl, apiKey })))) onSaved();
    };

    return (
        // The Local Service says what is wrong with an address, so the browser's own check stays out of the way.
        <form noValidate onSubmit={(event) => void handleSubmit(event)}>
            <Input
                type="url"
                value={baseUrl}
                onChange={(event) => setBaseUrl(event.target.value)}
                aria-label={t('add.baseUrl')}
                autoFocus={autoFocus}
            />
            <p className="mt-1.5 text-xs text-muted-foreground">{t('add.baseUrlHelp')}</p>
            <Label htmlFor={keyId} className="mb-1.5 mt-3 block">
                {t('add.optionalApiKey')}
            </Label>
            <Input
                id={keyId}
                type="password"
                value={apiKey}
                onChange={(event) => setApiKey(event.target.value)}
                placeholder={t('add.apiKeyPlaceholder')}
                autoComplete="off"
            />
            <SaveError message={errorMessage} />
            <FormButtons isSaving={isSaving} canSave={canSave} onCancel={onCancel} />
        </form>
    );
};
