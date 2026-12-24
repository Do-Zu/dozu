'use client';

import { useTranslations } from 'next-intl';
import { getKindDisplayName } from '@/constants/providerPresets';
import type { ConnectionView } from '@/types/ai/providerConnection';
import { getMetaParts } from '@/utils/ai/providerView';

/** The small line under a connection's name: its kind, how the Learner is connected, and where to. */
const ProviderMeta = ({ connection }: { connection: ConnectionView }) => {
    const t = useTranslations('providers');
    const parts = getMetaParts(connection).map((part) =>
        t(`card.${part.key}`, 'values' in part ? part.values : undefined),
    );

    return (
        <p className="text-sm-compact text-muted-foreground [overflow-wrap:anywhere]">
            {[getKindDisplayName(connection.kind), ...parts].join(' · ')}
        </p>
    );
};

export default ProviderMeta;
