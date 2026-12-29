export const INVALID_RATING_MESSAGE = 'Invalid rating option';
export const INVALID_STATUS_MESSAGE = 'Invalid card status';
export const NULL_STEP_MESSAGE = 'Card step is NULL';

// Ease moves by a fixed step per rating, as in Anki. Multiplying it instead compounds: a run of Easy ratings
// pushes it past what the decimal(3,2) column holds. The ceiling is the highest starting ease a setting allows.
export const MINIMUM_EASE = 1.3;
export const MAXIMUM_EASE = 5;
export const AGAIN_EASE_CHANGE = -0.2;
export const HARD_EASE_CHANGE = -0.15;
export const EASY_EASE_CHANGE = 0.15;
