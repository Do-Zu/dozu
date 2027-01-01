import type { Timeline } from './engine';

/**
 * A session that is written while it is told: the steps arrive one by one. `arriving`: more may come. `complete`: every step
 * is there. `lost`: the writer stopped before the end (the connection was lost, or the provider stopped); what there is can
 * still be told, to its end and then its whole picture.
 */
export type ArrivalStatus = 'arriving' | 'complete' | 'lost';

/** Why a session stopped: the provider stopped or the connection was lost, or the provider answered and what came did not pass the checks of the app. */
export type LostBecause = 'provider' | 'checks';

export interface Arrival {
    status: ArrivalStatus;
    /** With `lost`: why. Not known counts as `provider`. */
    lostBecause?: LostBecause;
    /** The names of the steps the writer planned, as they came: more than the steps that exist while it writes. */
    plan: string[];
    /** With `lost`: the learner asked again and the new explanation has not given a step yet. The steps there are stay on screen, and asking is not offered again. */
    retrying?: boolean;
    /** The learner asks for the explanation again (offered when the connection is lost). */
    onRetry?: () => void;
    /** The learner stops waiting for the first steps. */
    onStop?: () => void;
}

export interface TrackStep {
    name: string;
    /** How many sentences the step has: the length of its piece of the track. A step not there yet is given a usual length. */
    count: number;
    /** Whether the step is there and can be opened. */
    ready: boolean;
}

/** The sentences of a step not written yet, for the width of its place in the track. */
export const USUAL_SENTENCES = 3;

/** The steps in the track: those that exist, then those that are planned and not there yet (only while more may come). */
export const trackSteps = (timeline: Timeline, names: string[], arrival?: Arrival): TrackStep[] => {
    const there: TrackStep[] = timeline.steps.map((s, i) => ({ name: names[i] ?? '', count: s.last - s.first + 1, ready: true }));
    if (!arrival || arrival.status !== 'arriving') return there;
    const later = arrival.plan.slice(there.length).map((name) => ({ name, count: USUAL_SENTENCES, ready: false }));
    return [...there, ...later];
};

/** The key of the line that tells the learner a session stopped before its end: it must not blame the provider when the provider did answer. */
export const lostNoteKey = (arrival: Arrival): 'lost' | 'lostChecks' => (arrival.lostBecause === 'checks' ? 'lostChecks' : 'lost');
