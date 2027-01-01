/**
 * What the explaining player tells the lesson page (its phase, the lesson line it lights) is told when it changes, not each time the
 * player's effect runs: a page that renders again hands the player new callbacks, and an effect that runs again with the same phase
 * must not fold the lesson away that the learner just brought back, or pause the video the learner just resumed.
 */
export const onlyWhenChanged = <T>(send: (value: T) => void): ((value: T) => void) => {
    let told = false;
    let last: T | undefined;
    return (value) => {
        if (told && Object.is(last, value)) return;
        told = true;
        last = value;
        send(value);
    };
};
