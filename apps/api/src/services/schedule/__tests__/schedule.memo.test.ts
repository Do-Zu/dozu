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
        (scheduleRepo.getSavedSessions as jest.Mock).mockResolvedValue([]);
        (scheduleRepo.getListItemTrackingByUserIdInWeek as jest.Mock).mockResolvedValue([
            {
                topicId: 1,
                type: 'flashcard',
                status: 'new',
                easinessFactor: '2.5',
                reviewInterval: 0,
                repetitionNumber: 0,
                nextReview: '2025-10-10T09:00:00.000Z',
            },
        ]);
    });

    it('reads saved sessions from the database every time, over a memoised schedule', async () => {
        (userRepository.getFreeTimeSlots as jest.Mock).mockResolvedValue({
            Friday: [{ startTime: '07:00', endTime: '22:00' }],
        });
        const service = new ScheduleService(new MemoryCache({ maxEntries: 10 }));
        const first = await service.generateRecommendSchedule(body);
        expect(Object.keys(first.schedules)).toHaveLength(1);

        (scheduleRepo.getSavedSessions as jest.Mock).mockResolvedValue([
            {
                topicId: 1,
                type: 'flashcard',
                priority: 0,
                amountItem: 1,
                startTime: new Date('2025-10-11T03:00:00.000Z'),
                endTime: new Date('2025-10-11T03:30:00.000Z'),
                title: 'Spanish',
                description: '',
            },
        ]);
        const second = await service.generateRecommendSchedule(body);

        expect(second.schedules).toEqual({
            '2025-10-11': [expect.objectContaining({ startTime: '2025-10-11T10:00:00', title: 'Spanish' })],
        });
        expect(scheduleRepo.getListItemTrackingByUserIdInWeek).toHaveBeenCalledTimes(1);
    });

    it('uses a free slot that ends at midnight', async () => {
        (userRepository.getFreeTimeSlots as jest.Mock).mockResolvedValue({
            Friday: [{ startTime: '00:00', endTime: '24:00' }],
        });
        const service = new ScheduleService(new MemoryCache({ maxEntries: 10 }));

        const { schedules } = await service.generateRecommendSchedule(body);

        expect(Object.values(schedules).flat()).toHaveLength(1);
    });
});
