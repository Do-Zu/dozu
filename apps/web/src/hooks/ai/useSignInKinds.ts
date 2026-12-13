'use client';

import { useEffect, useState } from 'react';
import { getDozuBridge } from '@/lib/desktop-target';

/** The Provider kinds the Desktop App can sign in to. Empty in the Website build and while asking. */
export const useSignInKinds = (): string[] => {
    const [kinds, setKinds] = useState<string[]>([]);

    useEffect(() => {
        let isMounted = true;
        getDozuBridge()
            ?.signIn?.kinds()
            .then((offered) => {
                if (isMounted) setKinds(offered);
            })
            .catch(() => undefined);
        return () => {
            isMounted = false;
        };
    }, []);

    return kinds;
};
