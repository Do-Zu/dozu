'use client';

import { Calendar, Home, Settings, BarChart3, MessageCircle, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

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
} from '@/components/ui/sidebar';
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
import { useState } from 'react';
import { isActiveRoute } from './activeRoute';

const items = [
    {
        title: 'Home',
        url: ROUTES.HOME,
        icon: Home,
    },
    {
        title: 'Progress',
        url: ROUTES.PROGRESS,
        icon: BarChart3,
    },
];

const secondaryItems = [
    {
        title: 'Calendar',
        url: ROUTES.SCHEDULE,
        icon: Calendar,
    },
    {
        title: 'Settings',
        url: ROUTES.SETTING_SCHEDULE_SETUP,
        // current on every settings page, not only the one it opens
        activeUrl: '/setting',
        icon: Settings,
    },
    {
        title: 'Feedback',
        url: '#',
        icon: MessageCircle,
    },
];

export function AppSidebar() {
    const pathname = usePathname();
    const { hasRole } = useAuth();
    const [isFeedbackDialogOpen, setIsFeedbackDialogOpen] = useState(false);

    const { isDisplayPackages } = safeDestructure(getConfigLayoutPackageForSidebar(pathname));

    return (
        <Sidebar collapsible="icon">
            <SidebarHeader>
                <div className="flex items-center gap-2 py-2">
                    <div className="flex size-8 items-center justify-center rounded-lg group-data-[collapsible=icon]:mx-auto">
                        <SidebarTrigger />
                    </div>
                    <span className="font-semibold group-data-[collapsible=icon]:hidden">Dozu</span>
                </div>
            </SidebarHeader>

            <SidebarContent>
                <ScrollArea>
                    {hasRole(USER_ROLES.USER) && isDisplayPackages && (
                        <SidebarGroup className="group-data-[collapsible=icon]:hidden">
                            <SidebarGroupLabel>Packages</SidebarGroupLabel>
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
                                            <SidebarMenuButton asChild isActive={isActive} tooltip={item.title}>
                                                <Link href={item.url} aria-current={isActive ? 'page' : undefined}>
                                                    <item.icon />
                                                    <span>{item.title}</span>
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
                                    if (item.title === 'Feedback') {
                                        return (
                                            <SidebarMenuItem key={item.title}>
                                                <SidebarMenuButton
                                                    tooltip={item.title}
                                                    onClick={() => setIsFeedbackDialogOpen(true)}
                                                >
                                                    <item.icon />
                                                    <span>{item.title}</span>
                                                </SidebarMenuButton>
                                            </SidebarMenuItem>
                                        );
                                    }
                                    // Other items use Link navigation
                                    const isActive = isActiveRoute(pathname, item.activeUrl ?? item.url);
                                    return (
                                        <SidebarMenuItem key={item.title}>
                                            <SidebarMenuButton asChild isActive={isActive} tooltip={item.title}>
                                                <Link href={item.url} aria-current={isActive ? 'page' : undefined}>
                                                    <item.icon />
                                                    <span>{item.title}</span>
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
                            <SidebarGroupLabel>Admin</SidebarGroupLabel>
                            <SidebarGroupContent>
                                <SidebarMenu>
                                    <SidebarMenuItem>
                                        <SidebarMenuButton
                                            asChild
                                            isActive={isActiveRoute(pathname, ROUTES.ADMIN)}
                                            tooltip="Admin Panel"
                                        >
                                            <Link href={ROUTES.ADMIN}>
                                                <ShieldCheck />
                                                <span>Admin Panel</span>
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
