import { Request,Response } from 'express';
import { SuccessResponse } from '@/core/success';
import ProfileService from '@/services/profile/profile.service';

class ProfileController {
  // Get user profile (personal profile, no class-specific gamification)
  public async getProfile(req: Request, res: Response): Promise<void> {
    const userId = req.currentUser!.userId;
    const profile = await ProfileService.getProfile(userId);
    SuccessResponse.ok(res, profile);
  }

  // Update user profile
  async updateProfile(req: Request, res: Response): Promise<void> {
    const userId = req.currentUser!.userId;
    const updatedProfile = await ProfileService.updateProfile(userId, req.body);
    SuccessResponse.ok(res, updatedProfile, 'Profile updated successfully');
  }

  // Upload avatar

  // Update notification settings
  async updateNotificationSettings(req: Request, res: Response): Promise<void> {
    const userId = req.currentUser!.userId;

    const settings = await ProfileService.updateNotificationSettings(userId, req.body);
    SuccessResponse.ok(res, settings, 'Notification settings updated successfully');
  }

  // Update privacy settings
  async updatePrivacySettings(req: Request, res: Response): Promise<void> {
    const userId = req.currentUser!.userId;

    const settings = await ProfileService.updatePrivacySettings(userId, req.body);
    SuccessResponse.ok(res, settings, 'Privacy settings updated successfully');
  }

  // Update user settings (combined notification and privacy)
  async updateSettings(req: Request, res: Response): Promise<void> {
    const userId = req.currentUser!.userId;

    const settings = await ProfileService.updateSettings(userId, req.body);
    SuccessResponse.ok(res, settings, 'Settings updated successfully');
  }
}

// export default ProfileController;
export const profileController = new ProfileController();
