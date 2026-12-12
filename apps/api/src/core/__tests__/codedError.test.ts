/* eslint-disable no-undef */
jest.mock('@/utils/logger', () => ({
    __esModule: true,
    default: { info: jest.fn(), error: jest.fn(), warn: jest.fn(), debug: jest.fn() },
}));

import { BadRequest, CodedError, handleError } from '../error';

const respond = (error: unknown) => {
    const res = { headersSent: false, status: jest.fn().mockReturnThis(), json: jest.fn() };
    handleError(error, {} as never, res as never, jest.fn());
    return { res, body: res.json.mock.calls[0][0] as Record<string, unknown> };
};

describe('handleError', () => {
    it('adds errorCode to the body of a CodedError, next to the message', () => {
        const { res, body } = respond(new CodedError('The provider rejected this key.', 422, 'provider_rejected_key'));

        expect(res.status).toHaveBeenCalledWith(422);
        expect(body).toMatchObject({
            status: 'fail',
            code: 422,
            errorCode: 'provider_rejected_key',
            message: 'The provider rejected this key.',
        });
    });

    it('keeps the plain shape for every other error', () => {
        const { res, body } = respond(new BadRequest('nope'));

        expect(res.status).toHaveBeenCalledWith(400);
        expect(body).toMatchObject({ status: 'fail', code: 400, message: 'nope' });
        expect(body).not.toHaveProperty('errorCode');
    });

    it('does not repeat a piece of an unparseable body, which could be a key', () => {
        const parseError = Object.assign(new SyntaxError('Unexpected token "sk-SECRET" in JSON'), {
            type: 'entity.parse.failed',
        });

        const { res, body } = respond(parseError);

        expect(res.status).toHaveBeenCalledWith(400);
        expect(JSON.stringify(body)).not.toContain('sk-SECRET');
    });
});
