'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { RadioGroupItem } from '@/components/ui/radio-group';
import { findPreset, getKindDisplayName } from '@/constants/providerPresets';
import type { ConnectionModelsState, ProviderActionResult } from '@/hooks/ai/useProviderConnections';
import type { ConnectionTestResult, ConnectionView } from '@/types/ai/providerConnection';
import ConnectionTestResultMessage from './ConnectionTestResultMessage';
import ModelPicker from './ModelPicker';

interface ConnectionCardProps {
    connection: ConnectionView;
    modelsState: ConnectionModelsState | undefined;
    onSelectModel: (connectionId: string, modelId: string) => Promise<ProviderActionResult<ConnectionView>>;
    onTest: (connectionId: string) => Promise<ConnectionTestResult>;
    onRemove: (connection: ConnectionView) => void;
}

/** One Provider Connection. Must sit inside the page's RadioGroup, which holds which connection is the default. */
const ConnectionCard = ({ connection, modelsState, onSelectModel, onTest, onRemove }: ConnectionCardProps) => {
    const t = useTranslations('providers');
    const [isTesting, setIsTesting] = useState<boolean>(false);
    const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);

    const needsReentering = connection.status === 'secret_missing';
    const isSignIn = connection.authType === 'oauth';
    const { manageUsageUrl, planNotice } = findPreset(connection.kind) ?? {};
    // A connection becomes the default together with a model (PUT /api/ai/selection), so a model must exist first.
    const canBeDefault = !needsReentering && connection.selectedModel !== null;
    const radioId = `default-connection-${connection.id}`;

    const handleTest = async () => {
        setIsTesting(true);
        setTestResult(null);
        setTestResult(await onTest(connection.id));
        setIsTesting(false);
    };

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
                            {planNotice && !needsReentering && (
                                <Badge variant="secondary">{t(planNotice.badgeKey)}</Badge>
                            )}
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
                        {manageUsageUrl && (
                            <a
                                href={manageUsageUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="text-sm text-muted-foreground underline"
                            >
                                {t('card.manageUsage')}
                            </a>
                        )}
                    </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void handleTest()}
                        disabled={isTesting || needsReentering}
                    >
                        {isTesting ? t('card.testing') : t('card.test')}
                    </Button>
                    <Button type="button" variant="ghost" size="sm" onClick={() => onRemove(connection)}>
                        <Trash2 aria-hidden="true" />
                        {t('card.remove')}
                    </Button>
                </div>
            </CardHeader>
            <CardContent className="space-y-3">
                {needsReentering && (
                    <p role="alert" className="text-sm text-destructive">
                        {isSignIn ? t('card.signInAgainHelp') : t('card.needsReenteringHelp')}
                    </p>
                )}
                <ModelPicker connection={connection} modelsState={modelsState} onSelectModel={onSelectModel} />
                {testResult && <ConnectionTestResultMessage result={testResult} />}
            </CardContent>
        </Card>
    );
};

export default ConnectionCard;
