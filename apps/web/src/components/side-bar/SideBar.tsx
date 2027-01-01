'use client';

import { BarChart3, Calendar, Folder, Home, MessageCircle, Settings, ShieldCheck, X, LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import TreeView from '@/app/[locale]/home/components/package/TreeView';
import { DozuLogo } from '@/components/brand/DozuLogo';
import {
    Sidebar,
    SidebarContent,
    SidebarMenu,
    SidebarMenuButton,
    SidebarMenuItem,
    SidebarTrigger,
    useSidebar,
} from '@/components/ui/sidebar';
import { getConfigLayoutPackageForSidebar } from '@/configs/layout/layoutConfig';
import { useAuth } from '@/contexts/auth/AuthContext';
import { safeDestructure } from '@/utils';
import { USER_ROLES } from '@/utils/constants/roles';
import { ROUTES } from '@/utils/constants/routes';

import { FeedbackDialog } from '../feedback/FeedbackDialog';
import { AuthGuard } from '../permission/AuthGuard';
import { UserMenu } from '../toolbar/UserMenu';
import { Button } from '../ui/button';
import { ScrollArea } from '../ui/scroll-area';
import { isActiveRoute } from './activeRoute';

// `title` is a key of the `sidebar` messages
const mainItems = [
    { title: 'home', url: ROUTES.HOME, icon: Home },
    { title: 'progress', url: ROUTES.PROGRESS, icon: BarChart3 },
    { title: 'calendar', url: ROUTES.SCHEDULE, icon: Calendar },
];

// `sidebar-accent` has no dark value, so item states use the theme's `muted` and `primary`
const itemClassName = [
    'h-10 gap-2.5 rounded-xl px-2.5 py-0 font-medium [&>svg]:size-[18px]',
    'hover:bg-muted hover:text-foreground active:bg-muted active:text-foreground',
    'data-[active=true]:bg-primary data-[active=true]:font-semibold data-[active=true]:text-primary-foreground',
    'data-[active=true]:hover:bg-primary data-[active=true]:hover:text-primary-foreground',
    'data-[active=true]:active:bg-primary data-[active=true]:active:text-primary-foreground',
    'group-data-[collapsible=icon]:mx-auto group-data-[collapsible=icon]:!size-10 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:!p-0',
    'group-data-[collapsible=icon]:[&>span]:sr-only',
].join(' ');

interface NavItemProps {
    url: string;
    /** the section this item is current in, when that is wider than the page it opens */
    activeUrl?: string;
    icon: LucideIcon;
    label: string;
    pathname: string | null;
    onNavigate: () => void;
}

function NavItem({ url, activeUrl = url, icon: Icon, label, pathname, onNavigate }: NavItemProps) {
    const isActive = isActiveRoute(pathname, activeUrl);

    return (
        <SidebarMenuItem>
            <SidebarMenuButton asChild isActive={isActive} tooltip={label} className={itemClassName}>
                <Link href={url} aria-current={isActive ? 'page' : undefined} onClick={onNavigate}>
                    <Icon />
                    <span>{label}</span>
                </Link>
            </SidebarMenuButton>
        </SidebarMenuItem>
    );
}

// Home shows the sidebar as a floating pane of glass
const glassClassName =
    '[&>[data-sidebar=sidebar]]:!rounded-[20px] [&>[data-sidebar=sidebar]]:!bg-surface-raised/65 [&>[data-sidebar=sidebar]]:backdrop-blur-2xl [&>[data-sidebar=sidebar]]:backdrop-saturate-150';

export function AppSidebar({ isGlass = false }: { isGlass?: boolean }) {
    const pathname = usePathname();
    const t = useTranslations('sidebar');
    const { hasRole } = useAuth();
    const { isMobile, setOpen, setOpenMobile } = useSidebar();
    const [isFeedbackDialogOpen, setIsFeedbackDialogOpen] = useState(false);
    const closeMobileMenu = () => setOpenMobile(false);
    // the menu of a narrow window closes once the Learner has gone somewhere
    useEffect(() => setOpenMobile(false), [pathname, setOpenMobile]);

    const { isDisplayPackages } = safeDestructure(getConfigLayoutPackageForSidebar(pathname));

    return (
        <Sidebar
            collapsible="icon"
            variant={isGlass ? 'floating' : 'sidebar'}
            className={isGlass ? glassClassName : undefined}
        >
            <nav
                aria-label={t('main')}
                className="flex h-full min-h-0 flex-col gap-1 p-3 group-data-[collapsible=icon]:px-2.5"
            >
                <div className="mb-2 flex h-11 shrink-0 items-center gap-2.5 pl-1.5 pr-0.5 group-data-[collapsible=icon]:mb-0 group-data-[collapsible=icon]:h-auto group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:gap-1 group-data-[collapsible=icon]:px-0">
                    <Link
                        href={ROUTES.HOME}
                        onClick={closeMobileMenu}
                        aria-label="Dozu"
                        className="flex min-w-0 flex-1 items-center gap-2.5 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring group-data-[collapsible=icon]:h-11 group-data-[collapsible=icon]:flex-none"
                    >
                        <DozuLogo className="size-8 shrink-0" />
                    </Link>
                    {isMobile ? (
                        <Button
                            variant="ghost"
                            size="icon"
                            className="size-9 rounded-[10px] [&_svg]:size-[18px]"
                            aria-label={t('close')}
                            onClick={closeMobileMenu}
                        >
                            <X />
                        </Button>
                    ) : (
                        <SidebarTrigger
                            aria-label={t('toggle')}
                            className="size-9 rounded-[10px] group-data-[collapsible=icon]:size-10 group-data-[collapsible=icon]:rounded-xl [&_svg]:size-[18px]"
                        />
                    )}
                </div>

                <SidebarContent className="gap-1">
                    <ScrollArea>
                        <SidebarMenu>
                            {mainItems.map((item) => (
                                <NavItem
                                    key={item.title}
                                    url={item.url}
                                    icon={item.icon}
                                    label={t(item.title)}
                                    pathname={pathname}
                                    onNavigate={closeMobileMenu}
                                />
                            ))}
                        </SidebarMenu>

                        {hasRole(USER_ROLES.USER) && isDisplayPackages && (
                            <>
                                <div className="group-data-[collapsible=icon]:hidden">
                                    <div className="mt-5 px-2.5 pb-1 text-xs font-semibold text-muted-foreground">
                                        {t('packages')}
                                    </div>
                                    <AuthGuard>
                                        <TreeView />
                                    </AuthGuard>
                                </div>
                                {/* the rail has no room for the tree: one icon opens the sidebar to it */}
                                <SidebarMenu className="mt-1 hidden group-data-[collapsible=icon]:flex">
                                    <SidebarMenuItem>
                                        <SidebarMenuButton
                                            tooltip={t('packages')}
                                            aria-label={t('packages')}
                                            className={itemClassName}
                                            onClick={() => setOpen(true)}
                                        >
                                            <Folder />
                                        </SidebarMenuButton>
                                    </SidebarMenuItem>
                                </SidebarMenu>
                            </>
                        )}

                        {hasRole(USER_ROLES.ADMIN) && (
                            <SidebarMenu className="mt-5">
                                <NavItem
                                    url={ROUTES.ADMIN}
                                    icon={ShieldCheck}
                                    label={t('admin')}
                                    pathname={pathname}
                                    onNavigate={closeMobileMenu}
                                />
                            </SidebarMenu>
                        )}
                    </ScrollArea>
                </SidebarContent>

                <SidebarMenu className="shrink-0">
                    <SidebarMenuItem>
                        <SidebarMenuButton
                            tooltip={t('feedback')}
                            className={itemClassName}
                            onClick={() => setIsFeedbackDialogOpen(true)}
                        >
                            <MessageCircle />
                            <span>{t('feedback')}</span>
                        </SidebarMenuButton>
                    </SidebarMenuItem>
                    <NavItem
                        url={ROUTES.SETTING_SCHEDULE_SETUP}
                        activeUrl="/setting"
                        icon={Settings}
                        label={t('settings')}
                        pathname={pathname}
                        onNavigate={closeMobileMenu}
                    />
                </SidebarMenu>

                <div className="mt-2 shrink-0 border-t pt-2">
                    <UserMenu />
                </div>
            </nav>

            <FeedbackDialog open={isFeedbackDialogOpen} onOpenChange={setIsFeedbackDialogOpen} />
        </Sidebar>
    );
}
