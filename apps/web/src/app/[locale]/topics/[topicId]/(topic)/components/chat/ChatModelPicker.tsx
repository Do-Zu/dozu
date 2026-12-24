'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { Check, ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import Spinner from '@/components/ui/spinner';
import { cn } from '@/lib/utils';
import type { ConnectionView, ProviderModel } from '@/types/ai/providerConnection';
import { ROUTES } from '@/utils/constants/routes';
import { useChatModel } from '../../context/LessonChatContext';
import { currentChatModel } from '../../utils/chatModel.store';

/** Every word typed must be in the provider's name or the model's. A connection's id is never matched. */
const matches = (_value: string, search: string, keywords: string[] = []) => {
    const text = keywords.join(' ').toLowerCase();
    return search
        .toLowerCase()
        .split(/\s+/)
        .every((word) => text.includes(word))
        ? 1
        : 0;
};

const valueOf = (connectionId: string, modelId: string) => `${connectionId}/${modelId}`;

export interface IChatModelPickerProps {
    /** While a reply is coming the model cannot be changed. */
    disabled: boolean;
    onChanged: () => void;
}

/** The model that answers, and the list to change it: every connected provider's models, searchable. */
export default function ChatModelPicker({ disabled, onChanged }: IChatModelPickerProps) {
    const t = useTranslations('lessonOverview.chat.model');
    const router = useRouter();
    const { state, store } = useChatModel();
    const [open, setOpen] = useState(false);

    const connections = state.connections ?? [];
    const current = currentChatModel(state.connections);
    const currentValue = current ? valueOf(current.connection.id, current.modelId) : undefined;

    function handleOpenChange(next: boolean) {
        setOpen(next);
        if (next) void store.loadModels();
    }

    async function choose(connectionId: string, modelId: string) {
        if (valueOf(connectionId, modelId) === currentValue) return setOpen(false);
        if (await store.select(connectionId, modelId)) {
            setOpen(false);
            onChanged();
        }
    }

    /** The provider's list, with the chosen model kept in it even when the provider no longer names it. */
    function optionsOf(connection: ConnectionView): ProviderModel[] {
        const listed = state.models?.[connection.id]?.models ?? [];
        const chosen = current?.connection.id === connection.id ? current.modelId : null;
        return chosen && !listed.some((model) => model.id === chosen) ? [{ id: chosen }, ...listed] : listed;
    }

    return (
        <Popover open={open} onOpenChange={handleOpenChange}>
            <PopoverTrigger asChild>
                <Button
                    type="button"
                    variant="ghost"
                    disabled={disabled || state.saving}
                    title={current ? `${current.connection.label} · ${current.modelId}` : undefined}
                    aria-label={
                        current
                            ? t('chip', { provider: current.connection.label, model: current.modelId })
                            : t('choose')
                    }
                    className={cn(
                        'h-11 max-w-[45%] shrink-0 gap-1.5 bg-muted px-3.5 text-sm-compact [@container(min-width:480px)]:max-w-[55%]',
                        !current && 'bg-warning-soft text-warning-soft-foreground hover:bg-warning-soft',
                    )}
                >
                    {current ? (
                        <>
                            {/* a narrow panel has room for the model's name only */}
                            <span className="hidden font-normal text-muted-foreground [@container(min-width:480px)]:inline">
                                {current.connection.label}
                            </span>
                            <span className="min-w-0 truncate">{current.modelId}</span>
                        </>
                    ) : (
                        <span className="min-w-0 truncate">{t('choose')}</span>
                    )}
                    <ChevronDown className="shrink-0" />
                </Button>
            </PopoverTrigger>

            <PopoverContent side="top" align="start" className="w-[360px] max-w-[calc(100vw-2rem)] rounded-2xl p-2">
                <Command filter={matches} defaultValue={currentValue} className="bg-transparent">
                    <CommandInput placeholder={t('search')} />
                    <CommandList className="max-h-[min(320px,45vh)]">
                        {!state.loadingModels && <CommandEmpty>{t('empty')}</CommandEmpty>}

                        {connections.map((connection) => {
                            const error = state.models?.[connection.id]?.error;
                            return (
                                <CommandGroup key={connection.id} heading={connection.label}>
                                    {optionsOf(connection).map((model) => {
                                        const value = valueOf(connection.id, model.id);
                                        return (
                                            <CommandItem
                                                key={value}
                                                value={value}
                                                keywords={[connection.label, model.id, model.label ?? '']}
                                                onSelect={() => void choose(connection.id, model.id)}
                                                className="min-h-10 justify-between rounded-lg"
                                            >
                                                <span className="min-w-0 break-words">{model.label ?? model.id}</span>
                                                {value === currentValue && (
                                                    <>
                                                        <Check aria-hidden="true" />
                                                        <span className="sr-only">{t('selected')}</span>
                                                    </>
                                                )}
                                            </CommandItem>
                                        );
                                    })}
                                    {error && (
                                        <p className="px-2 py-1 text-sm-compact text-destructive-soft-foreground">
                                            {error}
                                        </p>
                                    )}
                                </CommandGroup>
                            );
                        })}

                        {state.loadingModels && (
                            <div role="status" className="flex items-center gap-2 p-2 text-sm text-muted-foreground">
                                <Spinner className="size-4" />
                                {t('loading')}
                            </div>
                        )}
                    </CommandList>
                </Command>

                {state.modelsFailed && (
                    <p role="alert" className="p-2 text-sm-compact text-destructive-soft-foreground">
                        {t('loadError')}
                    </p>
                )}
                {state.saveError && (
                    <p role="alert" className="p-2 text-sm-compact text-destructive-soft-foreground">
                        {t('saveError', { message: state.saveError })}
                    </p>
                )}

                <div className="border-t pt-1">
                    <Button
                        type="button"
                        variant="ghost"
                        className="h-10 w-full justify-start px-2 text-info-soft-foreground"
                        onClick={() => router.push(ROUTES.SETTING_PROVIDERS)}
                    >
                        {t('manage')}
                    </Button>
                    <p className="px-2 pb-1 text-xs text-muted-foreground">{t('shared')}</p>
                </div>
            </PopoverContent>
        </Popover>
    );
}
