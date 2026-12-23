'use client';

import { Calendar, Home, Settings, BarChart3, MessageCircle, ShieldCheck, X } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';

import {
    Sidebar,
    SidebarContent,
    SidebarGroup,
    SidebarGroupContent,
    SidebarGroupLabel,
    SidebarMenu,
    SidebarMenuButton,
    SidebarMenuItem,
    SidebarHeader,
    SidebarTrigger,
    useSidebar,
} from '@/components/ui/sidebar';
import logo from '@/app/icon.png';
import { Button } from '../ui/button';
import { AuthGuard } from '../permission/AuthGuard';
import { ROUTES } from '@/utils/constants/routes';
import { useAuth } from '@/contexts/auth/AuthContext';

import { UserMenu } from '../toolbar/UserMenu';
import TreeView from '@/app/[locale]/home/components/package/TreeView';
import { ScrollArea } from '../ui/scroll-area';
import { USER_ROLES } from '@/utils/constants/roles';
import { getConfigLayoutPackageForSidebar } from '@/configs/layout/layoutConfig';
import { safeDestructure } from '@/utils';
import { FeedbackDialog } from '../feedback/FeedbackDialog';
import { useEffect, useState } from 'react';
import { isActiveRoute } from './activeRoute';

// `title` is a key of the `sidebar` messages
const items = [
    {
        title: 'home',
        url: ROUTES.HOME,
        icon: Home,
    },
    {
        title: 'progress',
        url: ROUTES.PROGRESS,
        icon: BarChart3,
    },
];

const secondaryItems = [
    {
        title: 'calendar',
        url: ROUTES.SCHEDULE,
        icon: Calendar,
    },
    {
        title: 'settings',
        url: ROUTES.SETTING_SCHEDULE_SETUP,
        // current on every settings page, not only the one it opens
        activeUrl: '/setting',
        icon: Settings,
    },
    {
        title: 'feedback',
        url: '#',
        icon: MessageCircle,
    },
];

export function AppSidebar() {
    const pathname = usePathname();
    const t = useTranslations('sidebar');
    const { hasRole } = useAuth();
    const { isMobile, setOpenMobile } = useSidebar();
    const closeMobileMenu = () => setOpenMobile(false);
    // the menu of a narrow window closes once the Learner has gone somewhere
    useEffect(() => setOpenMobile(false), [pathname, setOpenMobile]);
    const [isFeedbackDialogOpen, setIsFeedbackDialogOpen] = useState(false);

    const { isDisplayPackages } = safeDestructure(getConfigLayoutPackageForSidebar(pathname));

    return (
        <Sidebar collapsible="icon">
            <SidebarHeader>
                <div className="flex h-11 items-center gap-2.5 group-data-[collapsible=icon]:h-auto group-data-[collapsible=icon]:flex-col">
                    <Link
                        href={ROUTES.HOME}
                        onClick={closeMobileMenu}
                        aria-label="Dozu"
                        className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                        <Image src={logo} alt="" width={32} height={32} className="size-8 shrink-0 object-contain" />
                        <span className="truncate text-lg font-bold group-data-[collapsible=icon]:hidden">Dozu</span>
                    </Link>
                    {isMobile ? (
                        <Button
                            variant="ghost"
                            size="icon"
                            className="size-9 rounded-[10px]"
                            aria-label={t('close')}
                            onClick={closeMobileMenu}
                        >
                            <X />
                        </Button>
                    ) : (
                        <SidebarTrigger aria-label={t('toggle')} className="size-9 rounded-[10px]" />
                    )}
                </div>
            </SidebarHeader>

            <SidebarContent>
                <ScrollArea>
                    {hasRole(USER_ROLES.USER) && isDisplayPackages && (
                        <SidebarGroup className="group-data-[collapsible=icon]:hidden">
                            <SidebarGroupLabel>{t('packages')}</SidebarGroupLabel>
                            <SidebarGroupContent>
                                <AuthGuard>
                                    <TreeView />
                                </AuthGuard>
                            </SidebarGroupContent>
                        </SidebarGroup>
                    )}

                    <SidebarGroup>
                        <SidebarGroupLabel>Navigation</SidebarGroupLabel>
                        <SidebarGroupContent>
                            <SidebarMenu>
                                {items.map((item) => {
                                    const isActive = isActiveRoute(pathname, item.url);
                                    return (
                                        <SidebarMenuItem key={item.title}>
                                            <SidebarMenuButton asChild isActive={isActive} tooltip={t(item.title)}>
                                                <Link
                                                    href={item.url}
                                                    aria-current={isActive ? 'page' : undefined}
                                                    onClick={closeMobileMenu}
                                                >
                                                    <item.icon />
                                                    <span>{t(item.title)}</span>
                                                </Link>
                                            </SidebarMenuButton>
                                        </SidebarMenuItem>
                                    );
                                })}
                            </SidebarMenu>
                        </SidebarGroupContent>
                    </SidebarGroup>

                    <SidebarGroup>
                        <SidebarGroupLabel>Tools</SidebarGroupLabel>
                        <SidebarGroupContent>
                            <SidebarMenu>
                                {secondaryItems.map((item) => {
                                    // Feedback item should open dialog instead of navigating
                                    if (item.title === 'feedback') {
                                        return (
                                            <SidebarMenuItem key={item.title}>
                                                <SidebarMenuButton
                                                    tooltip={t(item.title)}
                                                    onClick={() => setIsFeedbackDialogOpen(true)}
                                                >
                                                    <item.icon />
                                                    <span>{t(item.title)}</span>
                                                </SidebarMenuButton>
                                            </SidebarMenuItem>
                                        );
                                    }
                                    // Other items use Link navigation
                                    const isActive = isActiveRoute(pathname, item.activeUrl ?? item.url);
                                    return (
                                        <SidebarMenuItem key={item.title}>
                                            <SidebarMenuButton asChild isActive={isActive} tooltip={t(item.title)}>
                                                <Link
                                                    href={item.url}
                                                    aria-current={isActive ? 'page' : undefined}
                                                    onClick={closeMobileMenu}
                                                >
                                                    <item.icon />
                                                    <span>{t(item.title)}</span>
                                                </Link>
                                            </SidebarMenuButton>
                                        </SidebarMenuItem>
                                    );
                                })}
                            </SidebarMenu>
                        </SidebarGroupContent>
                    </SidebarGroup>

                    {hasRole('admin') && (
                        <SidebarGroup>
                            <SidebarGroupLabel>{t('admin')}</SidebarGroupLabel>
                            <SidebarGroupContent>
                                <SidebarMenu>
                                    <SidebarMenuItem>
                                        <SidebarMenuButton
                                            asChild
                                            isActive={isActiveRoute(pathname, ROUTES.ADMIN)}
                                            tooltip={t('admin')}
                                        >
                                            <Link href={ROUTES.ADMIN} onClick={closeMobileMenu}>
                                                <ShieldCheck />
                                                <span>{t('admin')}</span>
                                            </Link>
                                        </SidebarMenuButton>
                                    </SidebarMenuItem>
                                </SidebarMenu>
                            </SidebarGroupContent>
                        </SidebarGroup>
                    )}
                </ScrollArea>
            </SidebarContent>

            <SidebarGroup>
                <SidebarGroupLabel></SidebarGroupLabel>
                <SidebarGroupContent className="flex flex-col gap-4 ">
                    <UserMenu />
                </SidebarGroupContent>
            </SidebarGroup>

            <div className="w-full text-center text-[10px] text-muted-foreground group-data-[collapsible=icon]:hidden">
                © Dozu
            </div>

            {/* Feedback Dialog */}
            <FeedbackDialog open={isFeedbackDialogOpen} onOpenChange={setIsFeedbackDialogOpen} />
        </Sidebar>
    );
}
