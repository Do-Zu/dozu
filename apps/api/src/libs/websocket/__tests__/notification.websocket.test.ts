/* eslint-disable no-undef */
import { EventEmitter } from 'events';
import { NotificationWebSocketService } from '../notification.websocket';

function fakeSocket(id: string) {
    const socket = new EventEmitter() as EventEmitter & { id: string; connected: boolean; sent: Array<[string, unknown]> };
    socket.id = id;
    socket.connected = true;
    socket.sent = [];
    const emit = socket.emit.bind(socket);
    socket.emit = ((event: string, data: unknown) => {
        socket.sent.push([event, data]);
        return emit(event, data);
    }) as typeof socket.emit;
    return socket;
}

describe('NotificationWebSocketService presence (in memory, no Redis)', () => {
    const service = NotificationWebSocketService.getInstance() as any;

    async function connect(id: string, userId: string) {
        const socket = fakeSocket(id);
        service.setupSocketListeners(socket);
        socket.emit('register-user', userId);
        await new Promise(resolve => setImmediate(resolve));
        return socket;
    }

    it('delivers to every socket a user registered and reports presence', async () => {
        const a = await connect('s1', 'u1');
        const b = await connect('s2', 'u1');

        expect(await service.getUserSocketCount('u1')).toBe(2);
        expect(await service.isUserOnline('u1')).toBe(true);
        expect(await service.sendToUser('u1', 'ping', { x: 1 })).toBe(true);
        expect(a.sent).toContainEqual(['ping', { x: 1 }]);
        expect(b.sent).toContainEqual(['ping', { x: 1 }]);

        service.onSocketDisconnect(a);
        service.onSocketDisconnect(b);
    });

    it('forgets a socket when it disconnects', async () => {
        const a = await connect('s3', 'u2');
        service.onSocketDisconnect(a);
        await new Promise(resolve => setImmediate(resolve));

        expect(await service.isUserOnline('u2')).toBe(false);
        expect(await service.sendToUser('u2', 'ping', {})).toBe(false);
    });

    it('drops sockets that are no longer connected when sending', async () => {
        const a = await connect('s4', 'u3');
        a.connected = false;

        expect(await service.sendToUser('u3', 'ping', {})).toBe(false);
        expect(await service.getUserSocketIds('u3')).toEqual([]);
    });
});
