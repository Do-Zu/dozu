import { z } from 'zod';

/**
 * The shape of what the Settings page sends. Only the types are checked here; the rules the Learner can break
 * (a missing key, a bad address, a label that is too long) are checked by the service, which answers with a code.
 * Fields not named here, such as the `timestamp` and `timezone` the web client adds to every write, are dropped.
 */
const text = z.string().nullish();

export const testConnectionSchema = z.object({
    kind: text,
    baseUrl: text,
    apiKey: text,
});

export const addConnectionSchema = z.object({
    kind: text,
    label: text,
    baseUrl: text,
    apiKey: text,
    makeDefault: z.boolean().nullish(),
    signInId: text,
});

/** `kind` is not accepted: what a connection is cannot change. */
export const patchConnectionSchema = z.object({
    label: text,
    baseUrl: text,
    apiKey: text,
});

export const selectionSchema = z.object({
    connectionId: text,
    modelId: text,
});

export type TestConnectionDto = z.infer<typeof testConnectionSchema>;
export type AddConnectionDto = z.infer<typeof addConnectionSchema>;
export type PatchConnectionDto = z.infer<typeof patchConnectionSchema>;
export type SelectionDto = z.infer<typeof selectionSchema>;
