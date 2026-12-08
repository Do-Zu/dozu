import { EventEmitter } from 'node:events';
import { closeDatabaseOnShutdownMessage } from '@/desktop/db/shutdown';

// The Desktop App posts { type: 'dozu:shutdown' } to the Local Service (a utilityProcess) when the Learner quits;
// utilityProcess.kill() is a hard terminate on Windows, so this is the only chance for the exit backup.
const message = (data: unknown) => ({ data });
const portWith = () => Object.assign(new EventEmitter(), { posted: [] as unknown[], postMessage(m: unknown) { this.posted.push(m); } });

describe('shutting the Local Service down on request', () => {
    it('closes the database, then exits 0, when the Desktop App asks', async () => {
        const port = new EventEmitter();
        const order: string[] = [];
        closeDatabaseOnShutdownMessage(port, async () => void order.push('closed'), code => void order.push(`exit ${code}`));

        port.emit('message', message({ type: 'dozu:shutdown' }));
        await new Promise(resolve => setImmediate(resolve));

        expect(order).toEqual(['closed', 'exit 0']);
    });

    it('ignores other messages', async () => {
        const port = new EventEmitter();
        const order: string[] = [];
        closeDatabaseOnShutdownMessage(port, async () => void order.push('closed'), code => void order.push(`exit ${code}`));

        port.emit('message', message({ type: 'something-else' }));
        port.emit('message', message('dozu:shutdown'));
        await new Promise(resolve => setImmediate(resolve));

        expect(order).toEqual([]);
    });

    it('still exits, non-zero, when closing fails, and closes only once for repeated requests', async () => {
        const port = new EventEmitter();
        const order: string[] = [];
        closeDatabaseOnShutdownMessage(
            port,
            async () => {
                order.push('close');
                throw new Error('disk full');
            },
            code => void order.push(`exit ${code}`),
        );

        port.emit('message', message({ type: 'dozu:shutdown' }));
        port.emit('message', message({ type: 'dozu:shutdown' }));
        await new Promise(resolve => setImmediate(resolve));

        expect(order).toEqual(['close', 'exit 1']);
    });

    it('announces that it handles the request, so the Desktop App waits for it only when it can be asked', () => {
        const port = portWith();
        closeDatabaseOnShutdownMessage(port, async () => undefined, () => undefined);
        expect(port.posted).toEqual([{ type: 'dozu:shutdown-supported' }]);
    });
});
