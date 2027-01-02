'use client';

import { useState } from 'react';
import { Loader2, Minimize2, Save, Scaling } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useTopicWorkspace } from '../../context/TopicWorkspaceContext';
import { useNoteEditor } from '../../hooks/useNoteEditor';
import RichTextEditor from './RichTextEditor';

const SIZES = ['h-[28rem] w-[420px]', 'h-[40rem] w-[560px]', 'h-80 w-80'];

/**
 * The note in Picture-in-Picture Learning Mode: a window over the lesson page. It is drawn outside the tabs, so it stays when
 * another tab or the whiteboard takes their place.
 */
export default function FloatingNotes() {
    const t = useTranslations('topic.workspace.note');
    const { setIsPipMode } = useTopicWorkspace();
    const { content, setContent, save, saving } = useNoteEditor();
    const [size, setSize] = useState(0);

    return (
        <section
            aria-label={t('title')}
            className={cn(
                'fixed bottom-6 right-6 z-40 flex max-h-[calc(100vh-3rem)] max-w-[calc(100vw-3rem)] flex-col overflow-hidden rounded-2xl border bg-background shadow-2xl',
                SIZES[size],
            )}
        >
            <header className="flex shrink-0 items-center gap-1 bg-muted py-1.5 pl-4 pr-2">
                <h2 className="mr-auto font-semibold">{t('title')}</h2>
                <Button variant="ghost" size="icon" onClick={save} disabled={saving} aria-label={t('save')}>
                    {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
                </Button>
                <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setSize((size + 1) % SIZES.length)}
                    aria-label={t('size')}
                >
                    <Scaling className="size-4" />
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setIsPipMode(false)}>
                    <Minimize2 className="mr-1 size-4" />
                    {t('dock')}
                </Button>
            </header>
            <div className="min-h-0 flex-1 [&_.tiptap]:!min-h-40 [&_.tiptap]:!border-0 [&_.tiptap]:!p-4">
                <RichTextEditor content={content} onContentChange={setContent} />
            </div>
        </section>
    );
}
