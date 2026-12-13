'use client';

import React, { ComponentType, useEffect } from 'react';

import { ROUTES } from '@/utils/constants/routes';
import { useRouter } from 'next/navigation';
import PersonalTopicLibrary from '../topics/components/ui/PersonalTopicLibrary';
import CurrentProcessLearning from './components/CurrentProcessLearning';
import HeroSection from './components/HeroSection';
import Actions from './components/actions/Actions';
import LoadingPage from '@/app/loading';
import { useRoleChecker } from '@/hooks/useRoleChecker';
import { BackgroundGradient } from '@/components/common/BackgroundGradient';
import Title from './components/Title';

type Section = {
    key: string;
    Comp: ComponentType;
};

const SECTIONS: Section[] = [
    { key: 'bg', Comp: BackgroundGradient },
    { key: 'title', Comp: Title },
    { key: 'hero', Comp: HeroSection },
    { key: 'actions', Comp: Actions },
    { key: 'current', Comp: CurrentProcessLearning },
    { key: 'library', Comp: PersonalTopicLibrary },
];

// only for the Learner (and the admin, who is redirected)
const Home: React.FC = () => {
    const router = useRouter();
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
            {SECTIONS.map(({ key, Comp }) => (
                <Comp key={key} />
            ))}
        </div>
    );
};

export default Home;
