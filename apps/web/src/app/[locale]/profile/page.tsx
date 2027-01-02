'use client';

import React from 'react';
import { withAuth } from '@/hoc/withAuth';
import { ProfileHeader, LoadingState } from './components';
import { ProfileData } from '../../../types/profile';
import { useProfile } from '../../../hooks/useProfile';
import { isEmpty } from '@/utils';
import DataStatus from '@/components/errors/DataStatus';

const ProfilePage: React.FC = () => {
    const { profile, loading, error, updateProfile, uploadAvatar, removeAvatar } = useProfile();

    const shouldShowApiWarning = Boolean(error) && !loading;

    // Handlers
    const handleProfileUpdate = async (updatedProfile: ProfileData) => {
        await updateProfile(updatedProfile);
    };

    const handleAvatarUpdate = async (file: File) => {
        await uploadAvatar(file);
    };

    const handleAvatarRemove = async () => {
        await removeAvatar();
    };

    return (
        <LoadingState loading={loading} error={error}>
            {isEmpty(profile) ? (
                <DataStatus variant="empty" />
            ) : (
                <div className="container mx-auto space-y-6 py-8">
                    {shouldShowApiWarning && (
                        <div className="mb-4 rounded-md border border-warning/30 bg-warning-soft/50 p-4">
                            <p className="text-sm text-warning-soft-foreground">
                                ⚠️ Using demo data - API connection failed. {error && `Error: ${error}`}
                            </p>
                        </div>
                    )}

                    <ProfileHeader
                        profileData={profile!}
                        onProfileUpdate={handleProfileUpdate}
                        onAvatarUpdate={handleAvatarUpdate}
                        onAvatarRemove={handleAvatarRemove}
                    />
                </div>
            )}
        </LoadingState>
    );
};

export default withAuth(ProfilePage);
