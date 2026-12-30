/**
 * Decides whether a lesson tab stays mounted while another one is open. A tab is held while it has something that
 * unmounting would lose: a running generation, or work that is not saved.
 */
export function createTabHold(onChange: (kept: boolean) => void) {
    let holders = 0;

    return {
        /** Holds the tab. Returns the release, which does not close the tab by itself. */
        hold() {
            holders += 1;
            onChange(true);
            let released = false;
            return () => {
                if (released) return;
                released = true;
                holders -= 1;
            };
        },
        /** The Learner moved to another tab: one that nothing holds closes. */
        leave() {
            if (holders === 0) onChange(false);
        },
    };
}
