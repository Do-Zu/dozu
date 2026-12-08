/* eslint-disable no-undef */
import { ScheduleService } from '../schedule.service';
import { MemoryCache } from '@/libs/cache/memoryCache';
import { scheduleRepo } from '@/repositories/schedule/schedule.repo';
import { userRepository } from '@/repositories/user/user.repo';

jest.mock('@/repositories/schedule/schedule.repo');
jest.mock('@/repositories/user/user.repo');

describe('ScheduleService - in-memory memo', () => {
    const body = { userId: 7, fromDate: '2025-10-10', toDate: '2025-10-12', timezone: 'Asia/Ho_Chi_Minh' };

    beforeEach(() => {
        (userRepository.getFreeTimeSlots as jest.Mock).mockResolvedValue({});
    });

    it('serves an edited schedule back from memory instead of regenerating it', async () => {
        const service = new ScheduleService(new MemoryCache({ maxEntries: 10 }));
        const updates = [{ itemId: 1 }] as never;

        // generateRecommendSchedule reads the window ending the day after toDate, so edits are stored under that end date.
        await service.updateSessionSchedule({ ...body, toDate: '2025-10-13', updates });
        const result = await service.generateRecommendSchedule(body);

        expect(result).toBe(updates);
        expect(scheduleRepo.getListItemTrackingByUserIdInWeek).not.toHaveBeenCalled();
    });
});
