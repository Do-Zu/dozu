import { findPreset, type ProviderPreset } from '@/constants/providerPresets';
import type { ConnectionView } from '@/types/ai/providerConnection';

/** The plan notice is shown once on this computer for each Provider kind that has one. */
const seenKey = (kind: string) => `dozu:plan-notice-seen:${kind}`;

export const markPlanNoticeSeen = (kind: string): void => {
    try {
        window.localStorage.setItem(seenKey(kind), '1');
    } catch {
        // no storage: the notice comes back on the next visit
    }
};

const isSeen = (kind: string): boolean => {
    try {
        return window.localStorage.getItem(seenKey(kind)) !== null;
    } catch {
        return false;
    }
};

/** The first connection that draws on a plan the Learner has not been told about yet. */
export const findUnseenPlanNotice = (connections: ConnectionView[]): ProviderPreset | null => {
    for (const { kind, status } of connections) {
        const preset = findPreset(kind);
        if (preset?.planNotice && status === 'ok' && !isSeen(kind)) return preset;
    }
    return null;
};
