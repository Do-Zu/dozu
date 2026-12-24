'use client';

import React from 'react';
import { withAuth } from '@/hoc/withAuth';
import ProfilePage from '@/app/[locale]/profile/page';

// Use the main ProfilePage component in setting context
function SettingProfilePage() {
  return <ProfilePage />;
}

export default withAuth(SettingProfilePage);
