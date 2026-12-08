/* eslint-disable no-unused-vars */
import subscriptionService from '@/services/subscription/subscription.service';
import { FEATURE_USAGE_TYPE } from '../constants/subscription.constants';
import type { IFeatureLimitContext, IPlanFeature } from '../types/subscription.types';

/**
 * FeatureLimitChecker - Single Responsibility Principle
 * Responsible only for checking and validating feature usage limits
 */
export class FeatureLimitChecker {
    /**
     * Checks if the user has exceeded their feature limit
     * @param context - Feature limit context with user, plan, and feature details
     * @returns true if limit is exceeded, false otherwise
     */
    public async isLimitExceeded(context: IFeatureLimitContext): Promise<boolean> {
        const planFeature = await this.fetchPlanFeature(context.planId, context.featureId);

        return this.evaluateFeatureLimit(planFeature, context);
    }

    private async fetchPlanFeature(planId: number, featureId: number): Promise<IPlanFeature> {
        return subscriptionService.getFeatureAbilityOfPlan({ planId, featureId });
    }

    private async evaluateFeatureLimit(planFeature: IPlanFeature, _context: IFeatureLimitContext): Promise<boolean> {
        const { featureType, isEnabled } = planFeature;

        switch (featureType) {
            case FEATURE_USAGE_TYPE.BOOLEAN:
                return this.checkBooleanFeature(isEnabled);

            case FEATURE_USAGE_TYPE.USAGE:
                // Quota counters were deleted with Redis (ADR 0002); a usage feature is no longer metered.
                return false;

            default:
                return this.checkBooleanFeature(isEnabled);
        }
    }

    private checkBooleanFeature(isEnabled: boolean): boolean {
        return !isEnabled;
    }

}

export const featureLimitChecker = new FeatureLimitChecker();
