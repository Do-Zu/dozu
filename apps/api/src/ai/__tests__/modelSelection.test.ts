/* eslint-disable no-undef */
import { parseModelSelection } from '../modelSelection';

describe('parseModelSelection', () => {
    it('leaves "no choice" alone, so the Learner’s default applies', () => {
        expect(parseModelSelection(undefined)).toBeUndefined();
        expect(parseModelSelection(null)).toBeUndefined();
    });

    it('accepts a connection and a model', () => {
        expect(parseModelSelection({ connectionId: 'ollama', modelId: 'llama3' })).toEqual({
            connectionId: 'ollama',
            modelId: 'llama3',
        });
    });

    it.each([[{ connectionId: 'ollama' }], [{ modelId: 'x' }], [{ connectionId: '', modelId: 'x' }], ['llama3'], [42]])(
        'rejects %j as a bad request',
        input => {
            expect(() => parseModelSelection(input)).toThrow(expect.objectContaining({ statusCode: 400 }));
        }
    );

    it('drops anything else the caller sent along', () => {
        expect(parseModelSelection({ connectionId: 'a', modelId: 'b', apiKey: 'sk-secret' })).toEqual({
            connectionId: 'a',
            modelId: 'b',
        });
    });
});
