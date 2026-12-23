'use client';

import { Menu } from 'lucide-react';
import Image from 'next/image';
import { useTranslations } from 'next-intl';

import logo from '@/app/icon.png';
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
            <Image src={logo} alt="" width={28} height={28} className="size-7 object-contain" />
            <span className="text-base font-bold">Dozu</span>
        </header>
    );
}
