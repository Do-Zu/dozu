'use client';

import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { RadioGroupItem } from '@/components/ui/radio-group';
import { getKindDisplayName } from '@/constants/providerPresets';
import type { ConnectionModelsState, ProviderActionResult } from '@/hooks/ai/useProviderConnections';
import type { ConnectionView } from '@/types/ai/providerConnection';
import ModelPicker from './ModelPicker';

interface ConnectionCardProps {
    connection: ConnectionView;
    modelsState: ConnectionModelsState | undefined;
    onSelectModel: (connectionId: string, modelId: string) => Promise<ProviderActionResult<ConnectionView>>;
    onManage: (connection: ConnectionView) => void;
}

/** One Provider Connection. Must sit inside the page's RadioGroup, which holds which connection is the default. */
const ConnectionCard = ({ connection, modelsState, onSelectModel, onManage }: ConnectionCardProps) => {
    const t = useTranslations('providers');
    const needsReentering = connection.status === 'secret_missing';
    const isSignIn = connection.authType === 'oauth';
    // A connection becomes the default together with a model (PUT /api/ai/selection), so a model must exist first.
    const canBeDefault = !needsReentering && connection.selectedModel !== null;
    const radioId = `default-connection-${connection.id}`;

    return (
        <Card>
            <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
                <div className="flex items-start gap-3">
                    <RadioGroupItem
                        id={radioId}
                        value={connection.id}
                        disabled={!canBeDefault}
                        className="mt-1"
                        aria-label={t('card.makeDefault')}
                    />
                    <div className="space-y-1">
                        <CardTitle className="flex flex-wrap items-center gap-2 text-lg">
                            <Label htmlFor={radioId} className="text-lg font-semibold leading-none">
                                {connection.label}
                            </Label>
                            {connection.isDefault && <Badge>{t('card.default')}</Badge>}
                            {needsReentering && (
                                <Badge variant="destructive">
                                    {isSignIn ? t('card.signInAgain') : t('card.needsReentering')}
                                </Badge>
                            )}
                        </CardTitle>
                        <p className="text-sm text-muted-foreground">
                            {getKindDisplayName(connection.kind)}
                            {connection.keyHint
                                ? ` · ${t('card.keyHint', { hint: connection.keyHint })}`
                                : connection.authType === 'none'
                                  ? ` · ${t('card.noKey')}`
                                  : isSignIn && !needsReentering
                                    ? ` · ${t('card.signedIn')}`
                                    : ''}
                            {connection.baseUrl ? ` · ${t('card.address', { address: connection.baseUrl })}` : ''}
                        </p>
                    </div>
                </div>
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="shrink-0 rounded-3xl"
                    aria-label={t('row.manageNamed', { label: connection.label })}
                    onClick={() => onManage(connection)}
                >
                    {t('row.manage')}
                </Button>
            </CardHeader>
            <CardContent className="space-y-3">
                {needsReentering && (
                    <p role="alert" className="text-sm text-destructive">
                        {isSignIn ? t('card.signInAgainHelp') : t('card.needsReenteringHelp')}
                    </p>
                )}
                <ModelPicker
                    connection={connection}
                    modelsState={modelsState}
                    onSelectModel={onSelectModel}
                    className="max-w-sm"
                />
            </CardContent>
        </Card>
    );
};

export default ConnectionCard;
