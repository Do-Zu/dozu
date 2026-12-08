import { IFeatureUsageInterval } from '@/models/subscription';
import { endOfDay, endOfMonth, endOfWeek, endOfYear, startOfDay, startOfMonth, startOfWeek, startOfYear } from 'date-fns';

/**
 * Plan quota counters were removed with Redis (ADR 0002): the Desktop App has no plans.
 * Only the pure period arithmetic that subscription creation still uses remains.
 */
class FeatureUsageService {
    public getPeriodRange({
        date,
        interval,
    }: {
        date: string | Date;
        timezone: string;
        interval: IFeatureUsageInterval;
    }) {
        switch (interval) {
            case 'daily':
                return { start: startOfDay(date), end: endOfDay(date) };
            case 'weekly':
                return {
                    start: startOfWeek(date, { weekStartsOn: 1 }),
                    end: endOfWeek(date, { weekStartsOn: 1 }),
                };
            case 'monthly':
                return { start: startOfMonth(date), end: endOfMonth(date) };
            case 'yearly':
                return { start: startOfYear(date), end: endOfYear(date) };
            case 'lifetime':
                return {
                    start: new Date('1970-01-01'),
                    end: new Date('2099-12-31'), // Arbitrary far future date
                };
            default:
                return { start: startOfDay(date), end: endOfDay(date) };
        }
    }
}

export const featureUsageService = new FeatureUsageService();
