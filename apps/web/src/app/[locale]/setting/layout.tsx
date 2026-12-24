import { ReactNode } from 'react';
import SettingsTabs from './components/SettingsTabs';
import { TooltipProvider } from '@radix-ui/react-tooltip';

const SettingsLayout = ({ children }: { children: ReactNode }) => {
    return (
        <TooltipProvider>
            <div className="h-full overflow-y-auto">
                <div className="mx-auto flex w-full max-w-[928px] flex-col gap-4 p-4 md:gap-6 md:px-6 md:pb-12 md:pt-8">
                    <SettingsTabs />
                    {children}
                </div>
            </div>
        </TooltipProvider>
    );
};

export default SettingsLayout;
