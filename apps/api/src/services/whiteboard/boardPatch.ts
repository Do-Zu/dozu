import { z } from 'zod/v4';
import { BadRequest } from '@/core/error';

/**
 * What the web client may save with `PATCH /topics/:topicId/board` (docs/lesson-whiteboard.md, "Saving"): the learner's
 * items, the parts they moved, and the answer they have typed so far. Everything is rebuilt from what is known, so the
 * table never holds a key the board did not write; anything that does not fit is refused, never cut.
 */

export const MAX_ITEMS = 200;
export const MAX_TEXT = 500;
/** The web board keeps at most this many points of one stroke. */
export const MAX_STROKE_POINTS = 5000;
/** Strokes together: far more than a learner draws in a few minutes, and a bound on what one request can store. */
export const MAX_TOTAL_POINTS = 50_000;
export const MAX_DRAFT = 400;
/** Board coordinates are small numbers; anything near this is a mistake or an attack. */
const REACH = 1_000_000;

const coordinate = z.number().finite().min(-REACH).max(REACH);
const id = z.string().min(1).max(64);
const color = z.enum(['ink', 'blue', 'amber', 'green']);
const base = { id, color };

const item = z.discriminatedUnion('kind', [
    z.object({ ...base, kind: z.literal('text'), x: coordinate, y: coordinate, text: z.string().refine(text => Array.from(text).length <= MAX_TEXT, `text is at most ${MAX_TEXT} characters`) }),
    z.object({ ...base, kind: z.enum(['rect', 'ellipse']), x: coordinate, y: coordinate, w: coordinate, h: coordinate }),
    z.object({ ...base, kind: z.literal('arrow'), x1: coordinate, y1: coordinate, x2: coordinate, y2: coordinate }),
    z.object({
        ...base,
        kind: z.literal('marker'),
        points: z.array(z.tuple([coordinate, coordinate])).max(MAX_STROKE_POINTS, `a stroke has at most ${MAX_STROKE_POINTS} points`),
    }),
]);

const point = z.object({ x: coordinate, y: coordinate });

const savedBoard = z.object({
    format: z.literal(1, { error: 'learnerItems.format must be 1' }),
    items: z.array(item).max(MAX_ITEMS, `A board holds at most ${MAX_ITEMS} items`),
    moved: z.record(z.string().max(64), point),
});

export type SavedLearnerItems = z.infer<typeof savedBoard>;

export interface BoardPatch {
    learnerItems?: SavedLearnerItems;
    /** The answer typed in the box and not checked yet. */
    draft?: string;
    /** The question typed in the question box and not sent yet. */
    askDraft?: string;
    /** The learner still disagrees after the tutor's reply (F24). */
    stillDisagrees?: boolean;
}

const where = (path: PropertyKey[]) => path.map(String).join('.');

export function parseBoardPatch(body: unknown, partIds: string[]): BoardPatch {
    if (typeof body !== 'object' || body === null || Array.isArray(body)) throw new BadRequest('The body must be an object');
    const raw = body as Record<string, unknown>;
    const patch: BoardPatch = {};

    if (raw.learnerItems !== undefined) {
        const parsed = savedBoard.safeParse(raw.learnerItems);
        if (!parsed.success) {
            const [issue] = parsed.error.issues;
            throw new BadRequest(`learnerItems is not a board of the right shape: ${where(issue.path)} ${issue.message}`.replace('  ', ' '));
        }
        const { items, moved } = parsed.data;

        const seen = new Set<string>();
        for (const { id: itemId } of items) {
            if (seen.has(itemId)) throw new BadRequest(`Two items have the same id "${itemId}"`);
            seen.add(itemId);
        }
        for (const partId of Object.keys(moved)) {
            if (!partIds.includes(partId)) throw new BadRequest(`"${partId}" is not a part of this board`);
        }
        const points = items.reduce((sum, entry) => sum + (entry.kind === 'marker' ? entry.points.length : 0), 0);
        if (points > MAX_TOTAL_POINTS) throw new BadRequest(`A board holds at most ${MAX_TOTAL_POINTS} points of drawing`);

        patch.learnerItems = parsed.data;
    }

    if (raw.draft !== undefined) {
        if (typeof raw.draft !== 'string' || Array.from(raw.draft).length > MAX_DRAFT) {
            throw new BadRequest(`draft must be text of at most ${MAX_DRAFT} characters`);
        }
        patch.draft = raw.draft;
    }

    if (raw.askDraft !== undefined) {
        if (typeof raw.askDraft !== 'string' || Array.from(raw.askDraft).length > MAX_DRAFT) {
            throw new BadRequest(`askDraft must be text of at most ${MAX_DRAFT} characters`);
        }
        patch.askDraft = raw.askDraft;
    }

    if (raw.stillDisagrees !== undefined) {
        if (typeof raw.stillDisagrees !== 'boolean') throw new BadRequest('stillDisagrees must be true or false');
        patch.stillDisagrees = raw.stillDisagrees;
    }
    return patch;
}
