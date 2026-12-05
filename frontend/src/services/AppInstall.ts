/**
 * Keeps the browser's offer to install PeerDrop as an app (beforeinstallprompt).
 * Chromium browsers make the offer while PeerDrop is not installed. Safari and Firefox never make it.
 */

/** Chromium's event behind the offer, missing from the DOM types. */
interface BeforeInstallPromptEvent extends Event {
    prompt(): Promise<void>;
    readonly userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let offer: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();

function setOffer(next: BeforeInstallPromptEvent | null) {
    offer = next;
    listeners.forEach(listener => listener());
}

/**
 * Starts keeping the offer. Should be called once, before the first render,
 * since the browser makes the offer once per page load and early.
 */
export function listenForInstallOffer() {
    window.addEventListener("beforeinstallprompt", event => {
        // Keeps the browser from showing its own banner. The dashboard picks the moment.
        event.preventDefault();
        setOffer(event as BeforeInstallPromptEvent);
    });
    window.addEventListener("appinstalled", () => setOffer(null));
}

/** Returns true while the browser offers to install PeerDrop, false otherwise. */
export function canInstall(): boolean {
    return offer !== null;
}

export function subscribeToInstallOffer(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

/** Opens the browser's install dialog. An offer works once. It ends whatever the person picks. Nothing happens without an offer. */
export async function install(): Promise<void> {
    const current = offer;
    if (!current) {
        return;
    }
    setOffer(null);
    await current.prompt();
}
