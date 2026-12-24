'use client';

import { useAuth } from '@/contexts/auth/AuthContext';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
    DropdownMenuRadioGroup,
    DropdownMenuRadioItem,
} from '@/components/ui/dropdown-menu';
import { ChevronDown, Check, Loader2 } from 'lucide-react';
import { useTheme } from 'next-themes';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ROUTES } from '@/utils/constants/routes';
import { cn } from '@/lib/utils';
import { useLanguageSwitcher } from '@/hooks/useLanguageSwitcher';
import { THEMES } from '@/utils/constants/themes';
import { useTranslations } from 'next-intl';

export function UserMenu() {
    const t = useTranslations('userMenu');
    const router = useRouter();
    const { user } = useAuth();
    const { setTheme, theme } = useTheme();
    const [mounted, setMounted] = useState(false);
    const [showThemeOptions, setShowThemeOptions] = useState(false);
    const [showLanguageOptions, setShowLanguageOptions] = useState(false);
    const { current: currentLang, isPending, changeLocale, LANGS } = useLanguageSwitcher();
    const displayName = user?.fullName || user?.username || 'User';

    useEffect(() => setMounted(true), []);

    // Get user initials for avatar fallback
    const getInitials = () => {
        if (user.fullName) {
            const names = user.fullName.split(' ');
            if (names.length >= 2) {
                return (names[0][0] + names[names.length - 1][0]).toUpperCase();
            }
            return user.fullName.slice(0, 2).toUpperCase();
        }
        if (user.username) {
            return user.username.slice(0, 2).toUpperCase();
        }
        return 'U';
    };

    const currentTheme = theme || 'system';
    const selectedTheme = THEMES.find((t) => t.key === currentTheme);
    const selectedLang = LANGS.find((l) => l.code === currentLang);

    return (
        <div className="flex w-full flex-col">
            <DropdownMenu
                onOpenChange={(open) => {
                    if (!open) {
                        setShowThemeOptions(false);
                        setShowLanguageOptions(false);
                    }
                }}
            >
                <DropdownMenuTrigger asChild>
                    <button
                        aria-label={displayName}
                        title={displayName}
                        className={cn(
                            'flex h-11 w-full items-center gap-2.5 rounded-xl px-2.5 text-left transition-colors hover:bg-muted',
                            'group-data-[collapsible=icon]:mx-auto group-data-[collapsible=icon]:size-9 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:rounded-[10px] group-data-[collapsible=icon]:px-0',
                        )}
                    >
                        <Avatar className="size-7 shrink-0">
                            <AvatarImage src={user.avatarUrl} alt="" />
                            <AvatarFallback className="bg-muted text-xs font-semibold text-foreground">
                                {getInitials()}
                            </AvatarFallback>
                        </Avatar>
                        <span className="min-w-0 flex-1 truncate text-sm font-medium group-data-[collapsible=icon]:hidden">
                            {displayName}
                        </span>
                        <ChevronDown className="size-4 shrink-0 text-muted-foreground group-data-[collapsible=icon]:hidden" />
                    </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56" side="top" sideOffset={8}>
                    <DropdownMenuLabel className="font-normal">
                        <button
                            onClick={() => router.push(ROUTES.PROFILE)}
                            className="w-full text-left flex flex-col space-y-1 hover:opacity-80 transition-opacity cursor-pointer"
                        >
                            <p className="text-sm font-medium leading-none">{displayName}</p>
                        </button>
                    </DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                        onSelect={(e) => {
                            e.preventDefault();
                            setShowThemeOptions(!showThemeOptions);
                        }}
                        className="cursor-pointer"
                    >
                        <span className="flex-1 text-sm">{t('theme')}</span>
                        {selectedTheme &&
                            mounted &&
                            (() => {
                                const Icon = selectedTheme.icon;
                                return (
                                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                        <Icon className="h-3.5 w-3.5" />
                                        {/* <span>{selectedTheme.label}</span> */}
                                    </div>
                                );
                            })()}
                    </DropdownMenuItem>
                    {showThemeOptions && mounted && (
                        <DropdownMenuRadioGroup value={currentTheme} onValueChange={setTheme}>
                            {THEMES.map((themeOption) => {
                                const Icon = themeOption.icon;
                                return (
                                    <DropdownMenuRadioItem
                                        key={themeOption.key}
                                        value={themeOption.key}
                                        className="cursor-pointer pl-6"
                                    >
                                        <Icon className="mr-2 h-4 w-4" />
                                        {themeOption.labelVi}
                                    </DropdownMenuRadioItem>
                                );
                            })}
                        </DropdownMenuRadioGroup>
                    )}
                    <DropdownMenuItem
                        onSelect={(e) => {
                            e.preventDefault();
                            setShowLanguageOptions(!showLanguageOptions);
                        }}
                        className="cursor-pointer"
                    >
                        <span className="flex-1 text-sm">{t('language')}</span>
                        {selectedLang && (
                            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                <span className="text-sm leading-none">{selectedLang.flag}</span>
                                {/* <span>{selectedLang.label}</span> */}
                            </div>
                        )}
                    </DropdownMenuItem>
                    {showLanguageOptions &&
                        LANGS.map((lang) => {
                            const active = lang.code === currentLang;
                            return (
                                <DropdownMenuItem
                                    key={lang.code}
                                    onSelect={() => changeLocale(lang.code)}
                                    className="flex items-center gap-2 cursor-pointer pl-6"
                                    disabled={isPending}
                                >
                                    <span className="text-lg leading-none">{lang.flag}</span>
                                    <span className="flex-1 text-sm">{lang.label}</span>
                                    {isPending && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
                                    {!isPending && active && <Check className="h-4 w-4 text-brand" />}
                                </DropdownMenuItem>
                            );
                        })}
                </DropdownMenuContent>
            </DropdownMenu>
        </div>
    );
}
