'use client';

import React, { useEffect, useState } from 'react';

import { ROUTES } from '@/utils/constants/routes';
import { useRouter } from 'next/navigation';
import PersonalTopicLibrary from '../topics/components/ui/PersonalTopicLibrary';
import CurrentProcessLearning from './components/CurrentProcessLearning';
import FirstLessonHeading from './components/FirstLessonHeading';
import Actions from './components/actions/Actions';
import LoadingPage from '@/app/loading';
import { useRoleChecker } from '@/hooks/useRoleChecker';

// only for the Learner (and the admin, who is redirected)
const Home: React.FC = () => {
    const router = useRouter();
    const { isAdmin } = useRoleChecker();
    // a Learner with no lesson yet is asked for material instead of being shown an empty list
    const [isNewLearner, setIsNewLearner] = useState(false);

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
        <div className="mx-auto flex w-full max-w-4xl flex-col gap-8 px-4 py-6 md:px-8 md:py-9">
            {isNewLearner ? <FirstLessonHeading /> : <CurrentProcessLearning />}
            <Actions />
            <PersonalTopicLibrary onEmptyChange={setIsNewLearner} />
        </div>
    );
};

export default Home;
