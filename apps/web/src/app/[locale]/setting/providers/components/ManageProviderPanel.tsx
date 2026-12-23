'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { ExternalLink, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetClose, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { findPreset, getKindDisplayName } from '@/constants/providerPresets';
import type { ConnectionModelsState, ProviderActionResult } from '@/hooks/ai/useProviderConnections';
import type { ConnectionTestResult, ConnectionView } from '@/types/ai/providerConnection';
import ConnectionTestResultMessage from './ConnectionTestResultMessage';
import ModelPicker from './ModelPicker';
import ProviderMonogram from './ProviderMonogram';
import { useReturnFocus } from './useReturnFocus';

interface ManageProviderPanelContentProps {
    connection: ConnectionView;
    modelsState: ConnectionModelsState | undefined;
    onSelectModel: (connectionId: string, modelId: string) => Promise<ProviderActionResult<ConnectionView>>;
    onTest: (connectionId: string) => Promise<ConnectionTestResult>;
    onRemove: (connection: ConnectionView) => void;
}

/** What the panel holds. Must sit inside a Sheet, which names the title and the close button. */
export const ManageProviderPanelContent = ({
    connection,
    modelsState,
    onSelectModel,
    onTest,
    onRemove,
}: ManageProviderPanelContentProps) => {
    const t = useTranslations('providers');
    const [isTesting, setIsTesting] = useState<boolean>(false);
    const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);

    const kindName = getKindDisplayName(connection.kind);
    const needsReentering = connection.status === 'secret_missing';
    const isSignIn = connection.authType === 'oauth';
    const manageUsageUrl = findPreset(connection.kind)?.manageUsageUrl;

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
                <ModelPicker
                    connection={connection}
                    modelsState={modelsState}
                    onSelectModel={onSelectModel}
                    help={t('panel.modelHelp')}
                />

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
    const returnFocus = useReturnFocus();
    // The panel slides out after the connection is gone, so it keeps showing the last one it had.
    const [shown, setShown] = useState<ConnectionView | null>(connection);
    if (connection && connection !== shown) setShown(connection);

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
