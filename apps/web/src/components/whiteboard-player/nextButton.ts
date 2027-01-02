/**
 * What the Next button says. The text is short ("Next"), so that the button keeps its width whatever the step is called and
 * whether or not a question is open; the track above it already names the steps. The full name ("Next: {name}") is its name for a
 * screen reader and its tooltip. The last step keeps "See the whole picture".
 */
export const nextButton = ({
    lastStep,
    more,
    nextName,
    t,
}: {
    lastStep: boolean;
    more: boolean;
    nextName: string | undefined;
    t: (key: 'nextShort' | 'next' | 'seeWhole' | 'arrival.nextStep', values?: { name: string }) => string;
}): { short: string; full: string } => {
    if (lastStep && !more) return { short: t('seeWhole'), full: t('seeWhole') };
    if (nextName) return { short: t('nextShort'), full: t('next', { name: nextName }) };
    return { short: t('arrival.nextStep'), full: t('arrival.nextStep') };
};
