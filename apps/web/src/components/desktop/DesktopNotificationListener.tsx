'use client';

import { useEffect } from 'react';
import { useAuthStorage } from '@/app/[locale]/auth/hooks/useAuthStorage';
import { getDesktopApiUrl } from '@/configs/desktopRuntime';
import { toast } from '@/hooks/use-toast';

export default function DesktopNotificationListener() {
    const { isAuthenticated } = useAuthStorage();

    useEffect(() => {
        if (!isAuthenticated) return;
        let disposed = false;
        let stream: EventSource | undefined;

        void getDesktopApiUrl('/notifications/stream').then(url => {
            if (disposed) return;
            stream = new EventSource(url, { withCredentials: true });
            stream.onmessage = (event: MessageEvent<string>) => {
                try {
                    const { title, message } = JSON.parse(event.data);
                    if (typeof title === 'string' && typeof message === 'string') {
                        toast({ title, description: message });
                    }
                } catch {
                    // Ignore malformed events and keep the stream available.
                }
            };
        }).catch(() => {
            console.warn('Desktop notification endpoint is unavailable');
        });

        return () => {
            disposed = true;
            stream?.close();
        };
    }, [isAuthenticated]);

    return null;
}
