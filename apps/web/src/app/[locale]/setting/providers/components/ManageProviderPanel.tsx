'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { ExternalLink, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetClose, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { findPreset, getKindDisplayName } from '@/constants/providerPresets';
import type {
    ConnectionModelsState,
    ModelListFailure,
    ProviderActionResult,
} from '@/hooks/ai/useProviderConnections';
import { useReturnFocus } from '@/hooks/useReturnFocus';
import type { ConnectionTestResult, ConnectionView } from '@/types/ai/providerConnection';
import ConnectionTestResultMessage from './ConnectionTestResultMessage';
import { EditAddressForm, NameForm, ReplaceKeyForm, type UpdateConnection } from './ManageConnectionForms';
import ModelPicker from './ModelPicker';
import ProviderMonogram from './ProviderMonogram';
import { findManageButton, findPageHeading } from './focusTargets';

/** Which saved detail of a connection is being typed over. */
export type ConnectionEdit = 'api-key' | 'address';

interface ManageProviderPanelContentProps {
    connection: ConnectionView;
    modelsState: ConnectionModelsState | undefined;
    listFailure?: ModelListFailure;
    onSelectModel: (connectionId: string, modelId: string) => Promise<ProviderActionResult<ConnectionView>>;
    onTest: (connectionId: string) => Promise<ConnectionTestResult>;
    onRemove: (connection: ConnectionView) => void;
    onUpdate: UpdateConnection;
    /** Opens the panel with this already being edited, e.g. to replace a key that can no longer be read. */
    initialEditing?: ConnectionEdit;
}

/** What the panel holds. Must sit inside a Sheet, which names the title and the close button. */
export const ManageProviderPanelContent = ({
    connection,
    modelsState,
    listFailure,
    onSelectModel,
    onTest,
    onRemove,
    onUpdate,
    initialEditing,
}: ManageProviderPanelContentProps) => {
    const t = useTranslations('providers');
    const [isTesting, setIsTesting] = useState<boolean>(false);
    const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);
    const [editing, setEditing] = useState<ConnectionEdit | null>(initialEditing ?? null);
    const [hasAskedToEdit, setHasAskedToEdit] = useState<boolean>(false);

    const kindName = getKindDisplayName(connection.kind);
    const needsReentering = connection.status === 'secret_missing';
    const isSignIn = connection.authType === 'oauth';
    const manageUsageUrl = findPreset(connection.kind)?.manageUsageUrl;
    const hasKey = connection.authType === 'api-key';
    // A local runner has an address, and keeps it when a key is added to it.
    const hasAddress = connection.authType === 'none' || (hasKey && connection.baseUrl !== null);

    const startEditing = (edit: ConnectionEdit) => {
        setHasAskedToEdit(true);
        setEditing(edit);
    };

    const editFormProps = {
        connection,
        onUpdate,
        autoFocus: hasAskedToEdit,
        onCancel: () => setEditing(null),
        onSaved: () => {
            setEditing(null);
            // The last test was of the old key or address.
            setTestResult(null);
        },
    };

    const handleTest = async () => {
        setIsTesting(true);
        setTestResult(null);
        setTestResult(await onTest(connection.id));
        setIsTesting(false);
    };

    return (
        <>
            <div className="flex items-center gap-3 border-b px-6 py-5">
                <ProviderMonogram kind={connection.kind} />
                <div className="min-w-0 flex-1">
                    <SheetTitle className="break-words text-lg font-semibold">{connection.label}</SheetTitle>
                    {kindName !== connection.label && <p className="text-[13px] text-muted-foreground">{kindName}</p>}
                </div>
                <SheetClose asChild>
                    <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-9 shrink-0 rounded-[10px]"
                        aria-label={t('panel.close')}
                    >
                        <X aria-hidden="true" />
                    </Button>
                </SheetClose>
            </div>

            <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-6 py-5">
                <NameForm connection={connection} onUpdate={onUpdate} />

                <ModelPicker
                    connection={connection}
                    modelsState={modelsState}
                    onSelectModel={onSelectModel}
                    help={t('panel.modelHelp')}
                    // A lost key or sign-in is explained below, so its listing error would only repeat that.
                    hideListError={needsReentering}
                    listFailure={needsReentering ? undefined : listFailure}
                />

                {hasKey && (
                    <div>
                        <p className="mb-1.5 font-medium">{t('add.apiKey')}</p>
                        {needsReentering && (
                            <p role="alert" className="mb-2 text-[13px] text-destructive-soft-foreground">
                                {t('card.needsReenteringHelp')}
                            </p>
                        )}
                        {editing === 'api-key' ? (
                            <ReplaceKeyForm {...editFormProps} />
                        ) : (
                            <div className="flex items-center justify-between gap-3">
                                <span className="text-muted-foreground">
                                    {connection.keyHint && t('card.keyHint', { hint: connection.keyHint })}
                                </span>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="rounded-3xl"
                                    onClick={() => startEditing('api-key')}
                                >
                                    {t('panel.replaceKey')}
                                </Button>
                            </div>
                        )}
                    </div>
                )}

                {hasAddress && (
                    <div>
                        <p className="mb-1.5 font-medium">{t('add.baseUrl')}</p>
                        {editing === 'address' ? (
                            <EditAddressForm {...editFormProps} />
                        ) : (
                            <div className="flex items-center justify-between gap-3">
                                <span className="min-w-0 text-muted-foreground [overflow-wrap:anywhere]">
                                    {connection.baseUrl}
                                </span>
                                <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    className="rounded-3xl"
                                    onClick={() => startEditing('address')}
                                >
                                    {t('panel.editAddress')}
                                </Button>
                            </div>
                        )}
                    </div>
                )}

                {isSignIn &&
                    (needsReentering ? (
                        <p role="alert" className="text-sm text-destructive-soft-foreground">
                            {t('card.signInAgainHelp')}
                        </p>
                    ) : (
                        <div className="flex items-center justify-between gap-3">
                            <span className="text-muted-foreground">{t('card.signedIn')}</span>
                            {manageUsageUrl && (
                                <a
                                    href={manageUsageUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="inline-flex items-center gap-1.5 underline"
                                >
                                    {t('card.manageUsage')}
                                    <ExternalLink className="size-3.5" aria-hidden="true" />
                                </a>
                            )}
                        </div>
                    ))}

                <div className="flex flex-col items-start gap-2.5">
                    <Button
                        type="button"
                        variant="secondary"
                        onClick={() => void handleTest()}
                        disabled={isTesting || needsReentering}
                    >
                        {isTesting ? t('card.testing') : t('add.test')}
                    </Button>
                    {testResult && <ConnectionTestResultMessage result={testResult} />}
                </div>
            </div>

            <div className="border-t px-6 py-4">
                <Button
                    type="button"
                    variant="outline"
                    className="text-destructive-soft-foreground hover:bg-muted hover:text-destructive-soft-foreground"
                    onClick={() => onRemove(connection)}
                >
                    {t('panel.remove')}
                </Button>
            </div>
        </>
    );
};

interface ManageProviderPanelProps extends Omit<ManageProviderPanelContentProps, 'connection' | 'modelsState'> {
    /** The connection the Learner is managing. The panel is open while this is set. */
    connection: ConnectionView | null;
    modelsByConnection: Record<string, ConnectionModelsState>;
    onClose: () => void;
}

/** The side panel where one Provider Connection is changed, tested or removed. */
const ManageProviderPanel = ({ connection, modelsByConnection, onClose, ...actions }: ManageProviderPanelProps) => {
    const t = useTranslations('providers');
    // The panel slides out after the connection is gone, so it keeps showing the last one it had.
    const [shown, setShown] = useState<ConnectionView | null>(connection);
    if (connection && connection !== shown) setShown(connection);
    // Choosing a model or replacing a key takes the button that opened the panel away; removing takes them all.
    const returnFocus = useReturnFocus(() => (shown && findManageButton(shown.id)) ?? findPageHeading());

    return (
        <Sheet open={connection !== null} onOpenChange={(isOpen) => !isOpen && onClose()}>
            <SheetContent
                side="right"
                overlayClassName="bg-background/80"
                className="flex w-full max-w-[440px] flex-col gap-0 p-0 text-sm sm:max-w-[440px] [&>button]:hidden"
                aria-label={t('panel.title')}
                aria-labelledby={undefined}
                aria-describedby={undefined}
                {...returnFocus}
            >
                {shown && (
                    <ManageProviderPanelContent
                        key={shown.id}
                        connection={shown}
                        modelsState={modelsByConnection[shown.id]}
                        {...actions}
                    />
                )}
            </SheetContent>
        </Sheet>
    );
};

export default ManageProviderPanel;
