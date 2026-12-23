// The `sidebar_state` cookie that SidebarProvider writes is never read, and cookies are unreliable on the
// Desktop App's app:// origin, so the Learner's choice is kept in localStorage.
const STORAGE_KEY = 'dozu.sidebar.open';

type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function readSidebarOpen(storage?: KeyValueStorage): boolean {
    try {
        return (storage ?? window.localStorage).getItem(STORAGE_KEY) !== 'false';
    } catch {
        return true;
    }
}

export function saveSidebarOpen(open: boolean, storage?: KeyValueStorage): void {
    try {
        (storage ?? window.localStorage).setItem(STORAGE_KEY, String(open));
    } catch {
        // storage is blocked or full: the choice lasts until the next launch
    }
}
