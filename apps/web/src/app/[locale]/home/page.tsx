'use client';

import React, { ComponentType, ReactNode, useEffect } from 'react';

import { ROUTES } from '@/utils/constants/routes';
import { useRouter } from 'next/navigation';
import { useAuthStorage } from '../auth/hooks/useAuthStorage';
import PersonalTopicLibrary from '../topics/components/ui/PersonalTopicLibrary';
import CurrentProcessLearning from './components/CurrentProcessLearning';
import HeroSection from './components/HeroSection';
import Actions from './components/actions/Actions';
import LoadingPage from '@/app/loading';
import { useRoleChecker } from '@/hooks/useRoleChecker';
import { BackgroundGradient } from '@/components/common/BackgroundGradient';
import GuestLibraryPlaceholder from './components/GuestLibraryPlaceholder';
import Title from './components/Title';

type Section = {
    key: string;
    isAuth: boolean;
    Comp: ComponentType;
    ReplaceComp?: ReactNode;
};

const SECTIONS: Section[] = [
    { key: 'bg', isAuth: false, Comp: BackgroundGradient },
    { key: 'title', isAuth: false, Comp: Title },
    { key: 'hero', isAuth: false, Comp: HeroSection },
    { key: 'actions', isAuth: true, Comp: Actions },
    { key: 'current', isAuth: true, Comp: CurrentProcessLearning },
    { key: 'library', isAuth: true, Comp: PersonalTopicLibrary, ReplaceComp: <GuestLibraryPlaceholder /> },
];

// only for the Learner (and the admin, who is redirected)
const Home: React.FC = () => {
    const router = useRouter();
    const { isAuthenticated } = useAuthStorage();
    const { isAdmin } = useRoleChecker();

    // Block admin from accessing home page
    useEffect(() => {
        if (isAdmin) {
            router.replace(ROUTES.ADMIN);
            return;
        }
    }, [isAdmin, router]);

    // Show loading if redirecting admin
    if (isAdmin) {
        return <LoadingPage />;
    }

    return (
        <div className="relative flex flex-col h-full w-full">
            {SECTIONS.map(({ key, isAuth, Comp, ReplaceComp }) => (
                <React.Fragment key={key}>
                    {isAuth && !isAuthenticated ? (ReplaceComp ?? null) : <Comp />}
                </React.Fragment>
            ))}
        </div>
    );
};

export default Home;
