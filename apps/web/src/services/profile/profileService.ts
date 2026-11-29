import { ProfileData } from '../../types/profile';
import { getRequest, putRequest, deleteRequest } from '@/api/api';
import { getDesktopApiOrigin, getDesktopApiUrl, isDesktopBuild } from '@/configs/desktopRuntime';

const websiteApiOrigin = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3333';

export class ProfileService {
  private static async resolveAvatarLocation(avatarUrl: string): Promise<string> {
    if (!avatarUrl.startsWith('/uploads/')) return avatarUrl;
    if (!isDesktopBuild) return `${websiteApiOrigin}${avatarUrl}`;

    const origin = await getDesktopApiOrigin();
    const target = new URL(avatarUrl, origin);
    if (target.origin !== origin || !target.pathname.startsWith('/uploads/')) {
      throw new Error('Avatar URL is outside the desktop uploads path');
    }
    return target.href;
  }

  // Helper method to convert relative avatar URL to absolute URL
  private static convertAvatarUrl(avatarUrl: string | null | undefined): Promise<string> {
    return avatarUrl
      ? this.resolveAvatarLocation(avatarUrl)
      : Promise.resolve('https://via.placeholder.com/150x150?text=No+Avatar');
  }

  // Get user profile
  static async getProfile(): Promise<ProfileData> {
      const response = await getRequest<any, any>('/profile');
      const backendData = response.data;
     
      // Map backend data to frontend ProfileData format
      const mappedProfile: ProfileData = {
        id: backendData.profileId?.toString() || backendData.userId?.toString() || '',
        username: backendData.username || 'Unknown User',
        email: backendData.email || '',
        fullName: backendData.fullName || undefined,
        location: backendData.location || '',
        bio: backendData.bio || backendData.hobbiesTopic || '',
        joinDate: backendData.createdAt || new Date().toISOString(),
        avatar: await this.convertAvatarUrl(backendData.avatarUrl),
        university: backendData.university || '',
        major: backendData.major || '',
        notificationSettings: backendData.notificationSettings || undefined,
        privacySettings: backendData.privacySettings || undefined
      };
      return mappedProfile;
 
  }

  // Update user profile
  static async updateProfile(profileData: Partial<ProfileData>): Promise<ProfileData> {
      // Map frontend data to backend format before sending
      const backendUpdateData = {
        fullName: profileData.fullName || '',
        email: profileData.email,
        location: profileData.location,
        bio: profileData.bio,
        university: profileData.university,
        major: profileData.major
      };
      

      const response = await putRequest<any, any>('/profile', backendUpdateData);
      const backendData = response.data;
      
      // Map response back to frontend format
      const mappedProfile: ProfileData = {
        id: backendData.profileId?.toString() || backendData.userId?.toString() || '',
        username: backendData.username || 'Unknown User',
        email: backendData.email || '',
        fullName: backendData.fullName || undefined,
        location: backendData.location || '',
        bio: backendData.bio || backendData.hobbiesTopic || '',
        joinDate: backendData.createdAt || new Date().toISOString(),
        avatar: await this.convertAvatarUrl(backendData.avatarUrl),
        university: backendData.university || '',
        major: backendData.major || ''
      };
      
      return mappedProfile;
   
  }

  // Upload avatar
  static async uploadAvatar(file: File): Promise<{ avatarUrl: string }> {
    const formData = new FormData();
    formData.append('avatar', file);

    // Get auth token from localStorage
    const userString = isDesktopBuild ? null : localStorage.getItem('user');
    const token = userString ? JSON.parse(userString)?.accessToken : null;

    if (!isDesktopBuild && !token) {
      throw new Error('No authentication token found');
    }

    const endpoint = isDesktopBuild
      ? await getDesktopApiUrl('/profile/avatar')
      : `${websiteApiOrigin}/api/profile/avatar`;

    const response = await fetch(endpoint, {
      method: 'POST',
      ...(isDesktopBuild
        ? { redirect: 'error' as const, credentials: 'include' as const }
        : { headers: { Authorization: `Bearer ${token}` } }),
      body: formData,
    });

    if (!response.ok) {
      throw new Error(`Avatar upload failed (${response.status})`);
    }

    const result = await response.json();
    const avatarUrl = result?.data?.avatarUrl ?? result?.avatarUrl
      ?? (typeof result?.data === 'string' ? result.data : result);
    if (typeof avatarUrl !== 'string' || !avatarUrl) {
      throw new Error('Invalid response format from avatar upload');
    }

    return { avatarUrl: await this.resolveAvatarLocation(avatarUrl) };
  }

  // Remove avatar
  static async removeAvatar(): Promise<void> {
    await deleteRequest<void, void>('/profile/avatar');
  }

  // Change password
  static async changePassword(data: {
    currentPassword: string;
    newPassword: string;
  }): Promise<void> {
    await putRequest<typeof data, void>('/profile/password', data);
  }

  // Update notification settings
  static async updateNotificationSettings(settings: {
    dailyReminders: boolean;
    weeklyReports: boolean;
    achievementNotifications: boolean;
    emailNotifications: boolean;
    pushNotifications: boolean;
  }): Promise<{
    dailyReminders: boolean;
    weeklyReports: boolean;
    achievementNotifications: boolean;
    emailNotifications: boolean;
    pushNotifications: boolean;
  }> {
    const response = await putRequest<typeof settings, typeof settings>('/profile/notifications', settings);
    return response.data;
  }

  // Update privacy settings
  static async updatePrivacySettings(settings: {
    showProfile: boolean;
    showProgress: boolean;
    showAchievements: boolean;
    allowMessages: boolean;
  }): Promise<{
    showProfile: boolean;
    showProgress: boolean;
    showAchievements: boolean;
    allowMessages: boolean;
  }> {
    const response = await putRequest<typeof settings, typeof settings>('/profile/privacy', settings);
    return response.data;
  }

  // Update combined settings
  static async updateSettings(settings: {
    notifications?: {
      dailyReminders: boolean;
      weeklyReports: boolean;
      achievementNotifications: boolean;
      emailNotifications: boolean;
      pushNotifications: boolean;
    };
    privacy?: {
      showProfile: boolean;
      showProgress: boolean;
      showAchievements: boolean;
      allowMessages: boolean;
    };
  }): Promise<any> {
    const response = await putRequest<typeof settings, any>('/profile/settings', settings);
    return response.data;
  }

  // Get activity statistics
  static async getActivityStats(): Promise<{
    totalTopics: number;
    totalFlashcards: number;
    studyStreak: number;
    lastActivity: Date | null;
  }> {
    const response = await getRequest<any, {
      totalTopics: number;
      totalFlashcards: number;
      studyStreak: number;
      lastActivity: Date | null;
    }>('/profile/activity');
    return response.data;
  }

  // Get achievements
  static async getAchievements(): Promise<Array<{
    id: string;
    title: string;
    description: string;
    earnedAt: Date;
    icon: string;
  }>> {
    const response = await getRequest<any, Array<{
      id: string;
      title: string;
      description: string;
      earnedAt: Date;
      icon: string;
    }>>('/profile/achievements');
    return response.data;
  }

  // Delete account
  static async deleteAccount(): Promise<void> {
    await deleteRequest<void, void>('/profile');
  }
}
