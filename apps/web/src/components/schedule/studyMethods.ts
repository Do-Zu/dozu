/** `value` is what is stored (onboarding writes the same words); `key` names the translated label. */
export const STUDY_METHODS = [
    { value: 'Flashcards', key: 'flashcards' },
    { value: 'Quizzes', key: 'quizzes' },
    { value: 'Lesson reading', key: 'lessonReading' },
    { value: 'Whiteboard lesson', key: 'whiteboardLesson' },
    { value: 'Mind maps', key: 'mindMaps' },
    { value: 'Notes', key: 'notes' },
    { value: 'Feynman technique', key: 'feynman' },
    { value: 'Pomodoro', key: 'pomodoro' },
    { value: 'Learning games', key: 'learningGames' },
] as const;

/** This page used to offer "Questions" for what is now "Quizzes". */
export const normalizeMethods = (methods: string[]) =>
    Array.from(new Set(methods.map((method) => (method === 'Questions' ? 'Quizzes' : method))));
