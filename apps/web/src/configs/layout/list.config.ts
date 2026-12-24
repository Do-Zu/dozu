import { PageLayoutConfig } from './types';

// More specific patterns should come before more general ones.
export const layoutConfigs: PageLayoutConfig[] = [
    {
        pathPattern: '/${locale}/welcome',
        isDisplayFooter: false,
        isDisplaySidebar: false,
    },
    {
        pathPattern: '/${locale}/onboarding',
        isDisplayFooter: false,
        isDisplaySidebar: false,
    },
    {
        pathPattern: '/${locale}',
        isDisplayFooter: false,
        isDisplaySidebar: false,
    },
    {
        pathPattern: '/${locale}/admin',
        isDisplayFooter: false,
        isDisplaySidebar: false,
    },
    {
        pathPattern: '/${locale}/admin/*',
        isDisplayFooter: false,
        isDisplaySidebar: false,
    },
    {
        pathPattern: '/${locale}/topics/*',
        isDisplayFooter: false,
        isDisplaySidebar: true,
    },
];

export const displayPackagesConfigs: { pathPattern: string; isDisplayPackage: boolean }[] = [];
