'use client';

import { useState } from 'react';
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
import { toast } from '@/hooks/use-toast';
import { useReturnFocus } from '@/hooks/useReturnFocus';
import type { ProviderActionResult } from '@/hooks/ai/useProviderConnections';
import type { ConnectionView } from '@/types/ai/providerConnection';
import { findPageHeading } from './focusTargets';

interface RemoveConnectionDialogProps {
    /** The connection the Learner asked to remove. The dialog is open while this is set. */
    connection: ConnectionView | null;
    onClose: () => void;
    onRemove: (connectionId: string) => Promise<ProviderActionResult<null>>;
}

const RemoveConnectionDialog = ({ connection, onClose, onRemove }: RemoveConnectionDialogProps) => {
    const t = useTranslations('providers');
    const returnFocus = useReturnFocus(findPageHeading);
    const [isRemoving, setIsRemoving] = useState<boolean>(false);
    const [errorMessage, setErrorMessage] = useState<string | null>(null);
    // The dialog fades out after the connection is cleared, so it keeps wording the last one it had.
    const [shown, setShown] = useState<ConnectionView | null>(connection);
    if (connection && connection !== shown) setShown(connection);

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
            toast({ description: t('remove.removed', { label: connection.label }), className: 'rounded-2xl' });
            onClose();
        } else {
            setErrorMessage(t('remove.failed', { message: result.error.message }));
        }
    };

    return (
        // A Dialog, not an AlertDialog: it opens over the Manage panel, and only primitives from the same
        // @radix-ui/react-dialog stack correctly. AlertDialog ships an older one and leaves the page unclickable.
        <Dialog open={connection !== null} onOpenChange={handleOpenChange}>
            <DialogContent
                role="alertdialog"
                className="w-[calc(100%-32px)] max-w-[480px] gap-5 rounded-[20px] sm:rounded-[20px] [&>button]:hidden"
                {...returnFocus}
                // Removing needs an answer: a click beside the dialog is not one.
                onPointerDownOutside={(event) => event.preventDefault()}
            >
                <DialogHeader className="space-y-2">
                    <DialogTitle>{t('remove.title', { label: shown?.label ?? '' })}</DialogTitle>
                    <DialogDescription>
                        {shown?.authType === 'oauth'
                            ? t('remove.descriptionSignIn')
                            : shown?.authType === 'api-key'
                              ? t('remove.description')
                              : t('remove.descriptionLocal')}
                    </DialogDescription>
                </DialogHeader>
                {errorMessage && (
                    <p role="alert" className="text-sm text-destructive-soft-foreground">
                        {errorMessage}
                    </p>
                )}
                <DialogFooter className="gap-2 sm:gap-0">
                    <Button type="button" variant="outline" disabled={isRemoving} onClick={() => handleOpenChange(false)}>
                        {t('remove.cancel')}
                    </Button>
                    <Button
                        type="button"
                        variant="destructive"
                        disabled={isRemoving}
                        onClick={() => void handleConfirm()}
                    >
                        {isRemoving ? t('remove.removing') : t('remove.confirm')}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

export default RemoveConnectionDialog;
