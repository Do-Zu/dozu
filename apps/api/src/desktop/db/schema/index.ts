/**
 * The Desktop App schema: every table that survives ADR 0001 (no classes, plans,
 * subscriptions, payments, accounts or provider key pools). Unchanged Website models are
 * re-exported; the few that pointed at dropped tables have desktop versions beside this file.
 */
export * from '@/models/user.model';
export * from '@/models/package';
export * from '@/models/topic/topic.model';
export * from '@/models/flashcard.model';
export * from '@/models/flashcardBacklog.model';
export * from '@/models/inputSet.model';
export * from './embedding';
export * from '@/models/quiz/question.model';
export * from '@/models/quiz/quiz.model';
export * from '@/models/quiz/questionInQuiz.model';
export * from '@/models/quiz/quizResult.model';
export * from '@/models/quiz/questionResult.model';
export * from '@/models/tracking/itemSpacedRepetitionTracking.model';
export * from '@/models/tracking/taskProgress.model';
export * from '@/models/schedule/schedule.model';
export * from '@/models/schedule/studySlot.model';
export * from '@/models/schedule/reminder.model';
export * from '@/models/learningMethod.model';
export * from '@/models/studySlotLearningMethod.model';
export * from '@/models/mindmap/mindmap.model';
export * from '@/models/progress/progress.model';
export * from '@/models/progress/dailyStudy.model';
export * from '@/models/gamification/points.model';
export * from '@/models/gamification/streak-events.model';
export * from '@/models/gamification/achievement.model';
export * from '@/models/feynman';
export * from './ankiSetting';
export * from '@/models/topic/userTopicSetting.model';
export * from '@/models/note/note.model';
export * from './generationJob';
export * from './providerConnection';
export * from '@/models/chat/lessonChat.model';
export * from '@/models/whiteboard/lessonBoard.model';
