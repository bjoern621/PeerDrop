// Takes what another app shares to the installed PeerDrop (Web Share Target, see share_target in manifest.webmanifest).
// The share waits in IndexedDB, since the browser may stop this worker before the page asks for it.
// The page talks to it through the messages in src/services/ShareTarget.ts.

const SHARE_TARGET_PATH = "/share-target";
const DB_NAME = "share-target";
const STORE_NAME = "shares";
const SHARE_KEY = "pending";

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", event => {
    event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", event => {
    const url = new URL(event.request.url);
    if (
        event.request.method === "POST" &&
        url.origin === self.location.origin &&
        url.pathname === SHARE_TARGET_PATH
    ) {
        // A share that cannot be read still opens the dashboard, without the share.
        event.respondWith(
            receiveShare(event.request).catch(() =>
                Response.redirect("/connect", 303)
            )
        );
    }
});

self.addEventListener("message", event => {
    const port = event.ports[0];
    if (!port) {
        return;
    }
    if (event.data === "share:take") {
        event.waitUntil(takeShare().then(share => port.postMessage(share)));
    } else if (event.data === "share:clear") {
        event.waitUntil(writeShare(null).then(() => port.postMessage(null)));
    }
});

/** Keeps the shared files and text, then sends the window on to the dashboard. A new share replaces one still waiting. */
async function receiveShare(request) {
    const form = await request.formData();
    // An app sharing no file can still post the field as one empty file without a name.
    const files = form
        .getAll("files")
        .filter(file => file instanceof File && file.name !== "");
    const text = sharedText(
        form.get("title"),
        form.get("text"),
        form.get("url")
    );
    await writeShare(files.length > 0 || text !== "" ? { files, text } : null);
    return Response.redirect("/connect", 303);
}

/**
 * Joins the text and the link of a share, each once, since Android puts a link in either field.
 * The title counts only when both are empty, since apps name the file or the page in it.
 */
function sharedText(title, text, url) {
    const field = value => (typeof value === "string" ? value.trim() : "");
    const parts = [...new Set([field(text), field(url)])].filter(Boolean);
    return parts.length > 0 ? parts.join("\n") : field(title);
}

/**
 * Returns the waiting share as { files, text }, or null.
 * The text goes into the draft once. The share then keeps its files alone until the page clears it.
 */
async function takeShare() {
    const share = await readShare();
    if (share && share.text !== "") {
        await writeShare(
            share.files.length > 0 ? { ...share, text: "" } : null
        );
    }
    return share;
}

function openDb() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, 1);
        request.onupgradeneeded = () =>
            request.result.createObjectStore(STORE_NAME);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

async function readShare() {
    const db = await openDb();
    return new Promise((resolve, reject) => {
        const request = db
            .transaction(STORE_NAME)
            .objectStore(STORE_NAME)
            .get(SHARE_KEY);
        request.onsuccess = () => resolve(request.result ?? null);
        request.onerror = () => reject(request.error);
    }).finally(() => db.close());
}

/** Stores the share, or deletes it for null. */
async function writeShare(share) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(STORE_NAME, "readwrite");
        const store = transaction.objectStore(STORE_NAME);
        if (share) {
            store.put(share, SHARE_KEY);
        } else {
            store.delete(SHARE_KEY);
        }
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error);
    }).finally(() => db.close());
}
