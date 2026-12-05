/**
 * Talks to the service worker in public/sw.js, which takes what another app shares to the installed PeerDrop.
 * The share waits there until the page sends its files or the person discards them.
 */

const SERVICE_WORKER_URL = "/sw.js";

export interface SharedItems {
    /** Shared files, in the order the other app listed them. May be empty. */
    files: File[];
    /** Shared text and link, one per line. Empty once the page took it. */
    text: string;
}

/** Registers the service worker behind the share target. Browsers without service workers skip it. */
export function registerShareTarget() {
    if (!("serviceWorker" in navigator)) {
        return;
    }
    navigator.serviceWorker
        .register(SERVICE_WORKER_URL)
        .catch((err: unknown) => {
            console.error("Failed to register the service worker:", err);
        });
}

/**
 * Returns the share that waits for this page, or null.
 * The text comes back once, for the draft. The files come back on every call until clearSharedItems.
 */
export async function takeSharedItems(): Promise<SharedItems | null> {
    return (await ask("share:take")) as SharedItems | null;
}

/** Drops the waiting share. Nothing happens if none waits. */
export async function clearSharedItems(): Promise<void> {
    await ask("share:clear");
}

/** Sends a message to the controlling service worker and waits for its answer. Resolves to null without a controller. */
function ask(message: string): Promise<unknown> {
    const worker = navigator.serviceWorker?.controller;
    if (!worker) {
        return Promise.resolve(null);
    }
    return new Promise(resolve => {
        const channel = new MessageChannel();
        channel.port1.onmessage = event => resolve(event.data);
        worker.postMessage(message, [channel.port2]);
    });
}
