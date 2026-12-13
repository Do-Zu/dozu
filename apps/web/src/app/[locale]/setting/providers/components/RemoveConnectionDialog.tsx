'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { toast } from '@/hooks/use-toast';
import type { ProviderActionResult } from '@/hooks/ai/useProviderConnections';
import type { ConnectionView } from '@/types/ai/providerConnection';

interface RemoveConnectionDialogProps {
    /** The connection the Learner asked to remove. The dialog is open while this is set. */
    connection: ConnectionView | null;
    onClose: () => void;
    onRemove: (connectionId: string) => Promise<ProviderActionResult<null>>;
}

const RemoveConnectionDialog = ({ connection, onClose, onRemove }: RemoveConnectionDialogProps) => {
    const t = useTranslations('providers');
    const [isRemoving, setIsRemoving] = useState<boolean>(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);

    const handleOpenChange = (isOpen: boolean) => {
        if (isOpen || isRemoving) return;
        setErrorMessage(null);
        onClose();
    };

    const handleConfirm = async () => {
        if (!connection) return;
        setIsRemoving(true);
        setErrorMessage(null);
        const result = await onRemove(connection.id);
        setIsRemoving(false);

        if (result.ok) {
            toast({ description: t('remove.removed', { label: connection.label }) });
            onClose();
        } else {
            setErrorMessage(t('remove.failed', { message: result.error.message }));
        }
    };

    return (
        <AlertDialog open={connection !== null} onOpenChange={handleOpenChange}>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>{t('remove.title', { label: connection?.label ?? '' })}</AlertDialogTitle>
                    <AlertDialogDescription>
                        {connection?.authType === 'oauth'
                            ? t('remove.descriptionSignIn')
                            : connection?.authType === 'api-key'
                              ? t('remove.description')
                              : t('remove.descriptionLocal')}
                    </AlertDialogDescription>
                </AlertDialogHeader>
                {errorMessage && (
                    <p role="alert" className="text-sm text-destructive">
                        {errorMessage}
                    </p>
                )}
                <AlertDialogFooter>
                    <AlertDialogCancel disabled={isRemoving}>{t('remove.cancel')}</AlertDialogCancel>
                    <AlertDialogAction
                        disabled={isRemoving}
                        onClick={(event) => {
                            // Keep the dialog open until the Local Service has answered.
                            event.preventDefault();
                            void handleConfirm();
                        }}
                    >
                        {isRemoving ? t('remove.removing') : t('remove.confirm')}
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
};

export default RemoveConnectionDialog;
