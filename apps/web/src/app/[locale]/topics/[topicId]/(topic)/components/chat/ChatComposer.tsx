'use client';

import { FormEvent, KeyboardEvent, useLayoutEffect, useRef, useState } from 'react';
import { ArrowUp, Square } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';

const MAX_LENGTH = 4000;
const MAX_HEIGHT = 160;

export interface IChatComposerProps {
    streaming: boolean;
    onSend: (question: string) => void;
    onStop: () => void;
}

/** The question box: Enter sends, Shift+Enter starts a new line, and the button stops a reply that is coming. */
export default function ChatComposer({ streaming, onSend, onStop }: IChatComposerProps) {
    const t = useTranslations('lessonOverview.chat');
    const [draft, setDraft] = useState('');
    const inputRef = useRef<HTMLTextAreaElement>(null);

    useLayoutEffect(() => {
        const input = inputRef.current;
        if (!input) return;
        input.style.height = 'auto';
        input.style.height = `${Math.min(input.scrollHeight, MAX_HEIGHT)}px`;
    }, [draft]);

    function submit(event?: FormEvent) {
        event?.preventDefault();
        if (streaming || !draft.trim()) return;
        onSend(draft);
        setDraft('');
    }

    function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
        // while an input method composes a letter (Vietnamese, Japanese...), Enter belongs to it
        if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
        event.preventDefault();
        submit();
    }

    return (
        <form
            onSubmit={submit}
            className="flex items-end gap-2.5 rounded-2xl border border-input bg-background p-1.5 pl-4 focus-within:ring-2 focus-within:ring-ring"
        >
            <textarea
                ref={inputRef}
                rows={1}
                value={draft}
                maxLength={MAX_LENGTH}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={handleKeyDown}
                aria-label={t('placeholder')}
                placeholder={t('placeholder')}
                className="min-w-0 flex-1 resize-none self-center bg-transparent py-2 text-[15px] outline-none placeholder:text-muted-foreground"
            />
            {streaming ? (
                <Button type="button" size="icon" className="size-11 shrink-0 rounded-xl" onClick={onStop}>
                    <Square className="size-4 fill-current" />
                    <span className="sr-only">{t('stop')}</span>
                </Button>
            ) : (
                <Button type="submit" size="icon" className="size-11 shrink-0 rounded-xl" disabled={!draft.trim()}>
                    <ArrowUp className="size-[18px]" strokeWidth={2.5} />
                    <span className="sr-only">{t('send')}</span>
                </Button>
            )}
        </form>
    );
}
