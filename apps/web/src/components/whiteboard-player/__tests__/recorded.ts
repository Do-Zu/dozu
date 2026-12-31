import type { Session } from '../types';

import s_e01 from './recorded/e01.json';
import s_e02 from './recorded/e02.json';
import s_e03 from './recorded/e03.json';
import s_e04 from './recorded/e04.json';
import s_e05 from './recorded/e05.json';
import s_e06 from './recorded/e06.json';
import s_e07 from './recorded/e07.json';
import s_e08 from './recorded/e08.json';
import s_f_e01b from './recorded/f-e01b.json';
import s_f_e02 from './recorded/f-e02.json';
import s_f_e02b from './recorded/f-e02b.json';
import s_f_e04 from './recorded/f-e04.json';
import s_f_e05 from './recorded/f-e05.json';
import s_f_e06b from './recorded/f-e06b.json';
import s_p_g02 from './recorded/p-g02.json';
import s_p_g03 from './recorded/p-g03.json';
import s_p_g06 from './recorded/p-g06.json';
import s_p_g08 from './recorded/p-g08.json';
import s_p_g09 from './recorded/p-g09.json';

/**
 * Sessions the explaining writer really wrote (made-up passages, English and Vietnamese), taken from the recorded runs of the AI
 * test. `complete` is whether every step of the plan was written; the others were cut short. They are the data of the tests of
 * a session that arrives step by step: the sample is one session, these are nineteen.
 */
export interface Recorded {
    id: string;
    lang: 'en' | 'vi';
    planned: number;
    complete: boolean;
    session: Session;
}

export const RECORDED = [s_e01, s_e02, s_e03, s_e04, s_e05, s_e06, s_e07, s_e08, s_f_e01b, s_f_e02, s_f_e02b, s_f_e04, s_f_e05, s_f_e06b, s_p_g02, s_p_g03, s_p_g06, s_p_g08, s_p_g09] as unknown as Recorded[];
