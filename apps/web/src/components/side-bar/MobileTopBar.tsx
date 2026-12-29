'use client';

import { Menu } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { DozuLogo } from '@/components/brand/DozuLogo';
import { Button } from '@/components/ui/button';
import { useSidebar } from '@/components/ui/sidebar';

/** Below 768px the sidebar is a sheet; this bar is how the Learner opens it. */
export function MobileTopBar() {
    const t = useTranslations('sidebar');
    const { openMobile, toggleSidebar } = useSidebar();

    return (
        <header className="flex h-[60px] shrink-0 items-center gap-2.5 border-b bg-background px-2.5 md:hidden">
            <Button
                variant="ghost"
                size="icon"
                className="size-11 rounded-[10px] [&_svg]:size-5"
                aria-label={t('menu')}
                aria-expanded={openMobile}
                onClick={toggleSidebar}
            >
                <Menu />
            </Button>
            <DozuLogo className="size-7" />
            <span className="text-base font-bold">Dozu</span>
        </header>
    );
}
