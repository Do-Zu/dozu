import type { Session } from '../types';

import recE01 from './recorded/e01.json';
import recE02 from './recorded/e02.json';
import recE03 from './recorded/e03.json';
import recE04 from './recorded/e04.json';
import recE05 from './recorded/e05.json';
import recE06 from './recorded/e06.json';
import recE07 from './recorded/e07.json';
import recE08 from './recorded/e08.json';
import recFE01b from './recorded/f-e01b.json';
import recFE02 from './recorded/f-e02.json';
import recFE02b from './recorded/f-e02b.json';
import recFE04 from './recorded/f-e04.json';
import recFE05 from './recorded/f-e05.json';
import recFE06b from './recorded/f-e06b.json';
import recPG02 from './recorded/p-g02.json';
import recPG03 from './recorded/p-g03.json';
import recPG06 from './recorded/p-g06.json';
import recPG08 from './recorded/p-g08.json';
import recPG09 from './recorded/p-g09.json';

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

export const RECORDED = [recE01, recE02, recE03, recE04, recE05, recE06, recE07, recE08, recFE01b, recFE02, recFE02b, recFE04, recFE05, recFE06b, recPG02, recPG03, recPG06, recPG08, recPG09] as unknown as Recorded[];
