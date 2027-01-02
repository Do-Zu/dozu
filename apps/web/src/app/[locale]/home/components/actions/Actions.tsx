'use client';

import React, { useState } from 'react';
import { ArrowRight, Loader2, Upload } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

import { PasteLinkModal } from './PasteLinkModal';
import { UploadModal } from './UploadModal';
import { ActionProvider, useActionStore } from './context/ActionContext';
import { validateUrl } from './helper/helper';

function ActionsContent() {
    const t = useTranslations('home.composer');
    const { isProcessing, setShowLink, setShowUpload, setLinkDraft } = useActionStore((state) => state);
    const [link, setLink] = useState('');
    const isBusy = isProcessing();

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        const url = link.trim();

        if (url && !validateUrl(url)) {
            toast.error(t('invalidLink'));
            return;
        }

        setLinkDraft(url);
        setShowLink(true);
        setLink('');
    };

    return (
        <>
            <form
                onSubmit={handleSubmit}
                className="flex items-center gap-2 rounded-full border bg-surface-raised/65 py-2 pl-4 pr-2 shadow-lg backdrop-blur-2xl backdrop-saturate-150 focus-within:ring-2 focus-within:ring-ring sm:pl-5"
            >
                <Input
                    aria-label={t('linkLabel')}
                    placeholder={t('placeholder')}
                    value={link}
                    onChange={(e) => setLink(e.target.value)}
                    disabled={isBusy}
                    className="h-11 min-w-0 flex-1 border-0 bg-transparent px-0 text-md shadow-none focus-visible:ring-0 focus-visible:ring-offset-0"
                />
                <Button
                    type="button"
                    variant="outline"
                    className="h-11 rounded-full bg-surface-raised px-3 sm:px-4"
                    disabled={isBusy}
                    aria-label={t('uploadPdf')}
                    onClick={() => setShowUpload(true)}
                >
                    <Upload />
                    <span className="hidden sm:inline">{t('uploadPdf')}</span>
                    <span className="sm:hidden">PDF</span>
                </Button>
                <Button
                    type="submit"
                    size="icon"
                    className="size-11 shrink-0 rounded-full"
                    aria-label={t('create')}
                    disabled={isBusy}
                >
                    {isBusy ? <Loader2 className="animate-spin" /> : <ArrowRight />}
                </Button>
            </form>

            <UploadModal />
            <PasteLinkModal />
        </>
    );
}

export default function Actions() {
    return (
        <ActionProvider>
            <ActionsContent />
        </ActionProvider>
    );
}
