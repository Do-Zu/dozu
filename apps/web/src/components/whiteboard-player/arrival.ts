import type { Timeline } from './engine';

/**
 * A session that is written while it is told: the steps arrive one by one. `arriving`: more may come. `complete`: every step
 * is there. `lost`: the writer stopped before the end (the connection was lost, or the provider stopped); what there is can
 * still be told, to its end and then its whole picture.
 */
export type ArrivalStatus = 'arriving' | 'complete' | 'lost';

export interface Arrival {
    status: ArrivalStatus;
    /** The names of the steps the writer planned, as they came: more than the steps that exist while it writes. */
    plan: string[];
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
