'use client';

import { useTranslations } from 'next-intl';
import type { BoardError } from '../../utils/lessonBoard.store';

/** Why a request to the provider failed: the title for its code, then the Local Service's own words. */
export default function ErrorNotice({ error, children }: { error: BoardError; children?: React.ReactNode }) {
    const t = useTranslations('generate.stream.errors');
    const known = [
        'signin_required',
        'usage_limit',
        'context_too_long',
        'invalid_output',
        'provider_error',
        'request_failed',
        'connection_lost',
    ];
    return (
        <div
            role="alert"
            className="flex flex-col gap-1 rounded-xl border border-destructive/30 bg-destructive-soft px-4 py-3 text-sm text-destructive-soft-foreground"
        >
            {known.includes(error.code) && <p className="font-medium">{t(error.code)}</p>}
            <p>{error.message}</p>
            {children}
        </div>
    );
}
