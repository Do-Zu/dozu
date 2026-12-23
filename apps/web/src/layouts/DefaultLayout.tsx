'use client';

import { CSSProperties, ReactNode, useEffect, useState } from 'react';
import Footer from './components/Footer';
import { usePathname } from 'next/navigation';
import { getLayoutSettings } from '@/configs/layout/layoutConfig';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';
import { AppSidebar } from '@/components/side-bar/SideBar';
import { MobileTopBar } from '@/components/side-bar/MobileTopBar';
import { readSidebarOpen, saveSidebarOpen } from '@/components/side-bar/sidebarState';

interface LayoutProps {
    children: ReactNode;
    className?: string;
    isDisplayFooter?: boolean;
    isDisplaySidebar?: boolean;
    isDisplaySidebarInset?: boolean;
}

const DefaultLayout: React.FC<LayoutProps> = ({
    children,
    className = '',
    isDisplayFooter: explicitFooter,
}) => {
    const pathname = usePathname();
    const [sidebarOpen, setSidebarOpen] = useState(true);
    // read after mounting: the static export renders the default first
    useEffect(() => setSidebarOpen(readSidebarOpen()), []);

    const changeSidebarOpen = (open: boolean) => {
        setSidebarOpen(open);
        saveSidebarOpen(open);
    };

    const configSettings = getLayoutSettings(pathname);

    const displayFooter = explicitFooter !== undefined ? explicitFooter : configSettings.isDisplayFooter;

    const displaySidebar = configSettings.isDisplaySidebar;
    const displaySidebarInset = configSettings.isDisplaySidebarInset;

    // Warn about potential layout issues
    if (displaySidebar && !displaySidebarInset) {
        console.warn('Sidebar is enabled but SidebarInset is not. This may lead to layout issues.');
    }

    const hasSidebar = displaySidebar && displaySidebarInset;

    // Main layout content: `main` takes what is left under the top bar. On narrow windows it scrolls by itself so
    // that the bar and its menu button stay in view; wider windows scroll the document.
    const layoutContent = (
        <div className="flex h-svh flex-col bg-background transition-colors dark:bg-muted">
            {hasSidebar && <MobileTopBar />}
            <main className={`min-h-0 flex-1 overflow-auto bg-background md:overflow-visible ${className}`}>
                {children}
            </main>
            {displayFooter && <Footer />}
        </div>
    );

    const sidebarLayout = (
        <SidebarProvider
            open={sidebarOpen}
            onOpenChange={changeSidebarOpen}
            style={{ '--sidebar-width': '232px', '--sidebar-width-icon': '64px' } as CSSProperties}
        >
            <AppSidebar />
            <SidebarInset>{layoutContent}</SidebarInset>
        </SidebarProvider>
    );

    if (!hasSidebar) {
        return <>{layoutContent}</>;
    }

    // Wrap with SidebarInset if needed
    return sidebarLayout;
};

export default DefaultLayout;
