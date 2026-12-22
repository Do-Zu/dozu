'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
    DialogFooter,
} from '@/components/ui/dialog';

interface ConfirmSubmitDialogProps {
    open: boolean;
    answeredCount: number;
    totalQuestions: number;
    loading?: boolean;
    onCancel: () => void;
    onConfirm: () => Promise<void>;
}

const ConfirmSubmitDialog = ({
    open,
    answeredCount,
    totalQuestions,
    loading = false,
    onCancel,
    onConfirm,
}: ConfirmSubmitDialogProps) => {
    const t = useTranslations('quiz.doing.confirm');

    return (
        <Dialog open={open} onOpenChange={onCancel}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>{t('title')}</DialogTitle>
                    <DialogDescription>
                        {t('description', { answered: answeredCount, total: totalQuestions })}
                    </DialogDescription>
                </DialogHeader>
                <DialogFooter>
                    <Button variant="outline" onClick={onCancel} disabled={loading}>
                        {t('cancel')}
                    </Button>
                    <Button variant="destructive" onClick={onConfirm} disabled={loading}>
                        {loading ? t('submitting') : t('submitAnyway')}
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};

export default ConfirmSubmitDialog;
