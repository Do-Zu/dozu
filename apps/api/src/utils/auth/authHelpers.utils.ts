import { Request } from 'express';
import { LEARNER_ID } from '@/desktop/learner';

/**
 * Every request is the Learner's (ADR 0001): the Desktop App and the Website run on the same Local Service and
 * database, with one Learner and no accounts. The request is accepted so existing call sites stay as they are.
 */
export const getUserIdFromRequest = (_req?: Request): number => LEARNER_ID;
