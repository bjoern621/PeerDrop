/**
 * Sends files and folders to another peer through the PeerDrop page in a headless Chromium.
 * The receiver accepts the offer on their own device.
 *
 * Usage: `task send -- --to <token> <path>...`
 * PEERDROP_URL points it at another deployment than https://peerdrop.de.
 *
 * Exit codes:
 * 0 every transfer arrived
 * 1 wrong arguments or no PeerDrop page
 * 2 the recipient cannot receive: offline, own token, locked out or no server connection
 * 3 the receiver declined, left or let the offer wait too long
 * 4 a transfer broke off or stalled
 */
import { stat } from "node:fs/promises";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { chromium, type Browser, type Locator } from "@playwright/test";
import { Peer } from "../e2e/peers";
import dashboard from "../src/i18n/locales/en/dashboard.json" with { type: "json" };
import errorAsValue from "../src/util/ErrorAsValue";
import {
    CLIENT_TOKEN_CHARACTERS,
    CLIENT_TOKEN_LENGTH,
} from "../src/util/Constants";

const ACCEPT_TIMEOUT_MS = 10 * 60_000;
const RECIPIENT_CHECK_TIMEOUT_MS = 30_000;
/** The page ends a broken transfer on its own. This limit catches a row whose progress stops without that. */
const STALL_TIMEOUT_MS = 5 * 60_000;
const POLL_INTERVAL_MS = 1_000;

const EXIT = {
    usage: 1,
    unreachable: 2,
    notAccepted: 3,
    brokeOff: 4,
} as const;

const { hint, transfers } = dashboard;

/** Turns a text of the language file into a pattern that matches it with any value in each placeholder. */
function shown(template: string): RegExp {
    const parts = template
        .split(/\{\{\w+\}\}/)
        .map(part => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    return new RegExp(`^${parts.join(".+")}$`);
}

const RECIPIENT_READY = shown(hint.ready);
const RECIPIENT_REFUSED = [
    hint.offline,
    hint.ownToken,
    hint.blocked,
    hint.lost,
    hint.tokensLocked_one,
    hint.tokensLocked_other,
].map(shown);

type Outcome = "done" | "notAccepted" | "brokeOff";

const FINAL_STATES: [string, Outcome][] = [
    [transfers.status.done, "done"],
    [transfers.offer.declined, "notAccepted"],
    [transfers.notDelivered, "notAccepted"],
    [transfers.status.interrupted, "brokeOff"],
    [transfers.status.canceled, "brokeOff"],
];

type Row = { name: string; progress: string };

function fail(code: number, message: string): never {
    console.error(message);
    process.exit(code);
}

function parse() {
    const { values, positionals } = parseArgs({
        options: { to: { type: "string" } },
        allowPositionals: true,
    });
    const token = values.to?.toLowerCase() ?? "";
    const tokenFormat = new RegExp(
        `^[${CLIENT_TOKEN_CHARACTERS}]{${CLIENT_TOKEN_LENGTH}}$`
    );
    if (!tokenFormat.test(token)) {
        fail(
            EXIT.usage,
            `--to takes the recipient's token of ${CLIENT_TOKEN_LENGTH} letters and digits, got "${values.to ?? ""}".`
        );
    }
    if (positionals.length === 0) {
        fail(EXIT.usage, "Name at least one file or folder to send.");
    }
    // Task runs the script in frontend/. A relative path refers to the folder that task started in.
    const base = process.env.USER_WORKING_DIR ?? process.cwd();
    return { token, paths: positionals.map(path => resolve(base, path)) };
}

async function split(paths: string[]) {
    const files: string[] = [];
    const folders: string[] = [];
    for (const path of paths) {
        const [info, error] = await errorAsValue(stat(path));
        if (error) {
            fail(EXIT.usage, `Cannot read ${path}: ${error.message}`);
        }
        if (info.isDirectory()) {
            folders.push(path);
        } else {
            files.push(path);
        }
    }
    return { files, folders };
}

/** Waits until the hint under the recipient field says whether the recipient can receive. */
async function checkRecipient(peer: Peer, token: string) {
    await peer.recipientInput().fill(token);
    const deadline = Date.now() + RECIPIENT_CHECK_TIMEOUT_MS;
    while (Date.now() < deadline) {
        const text = (await peer.hint().textContent())?.trim() ?? "";
        if (RECIPIENT_READY.test(text)) {
            return;
        }
        if (RECIPIENT_REFUSED.some(pattern => pattern.test(text))) {
            fail(EXIT.unreachable, text);
        }
        await peer.page.waitForTimeout(POLL_INTERVAL_MS);
    }
    fail(
        EXIT.unreachable,
        `The page did not confirm ${token.toUpperCase()} within ${RECIPIENT_CHECK_TIMEOUT_MS / 1000} s.`
    );
}

async function readRows(peer: Peer, token: string): Promise<Row[]> {
    const headers = await peer.page
        .getByRole("table", { name: transfers.title })
        .getByRole("columnheader")
        .allTextContents();
    const progressColumn = headers.indexOf(transfers.columns.progress);
    return Promise.all(
        (await peer.rows().all()).map(async (row: Locator) => {
            const cells = (await row.getByRole("cell").allInnerTexts()).map(
                cell => cell.replace(/\s+/g, " ").trim()
            );
            // The progress cell opens on the recipient's token.
            const progress = cells[progressColumn] ?? "";
            return {
                name: cells[0] ?? "",
                progress: progress.replace(token.toUpperCase(), "").trim(),
            };
        })
    );
}

function outcomeOf(progress: string): Outcome | undefined {
    return FINAL_STATES.find(([text]) => progress.includes(text))?.[1];
}

/** Prints each row whose state changed, with a running percentage in steps of ten. */
function report(rows: Row[], printed: Map<string, string>) {
    for (const { name, progress } of rows) {
        const percent = /(\d+)\s*%/.exec(progress)?.[1];
        const shownState =
            percent === undefined
                ? progress
                : `${Math.floor(Number(percent) / 10) * 10}%`;
        if (printed.get(name) !== shownState) {
            printed.set(name, shownState);
            console.log(`${name}: ${progress}`);
        }
    }
}

/** Follows the rows until each one reached a final state, and returns the worst outcome. */
async function follow(peer: Peer, token: string): Promise<Outcome> {
    const printed = new Map<string, string>();
    const waitingSince = Date.now();
    let lastChange = Date.now();
    let lastSnapshot = "";
    for (;;) {
        const rows = await readRows(peer, token);
        report(rows, printed);
        const snapshot = JSON.stringify(rows);
        if (snapshot !== lastSnapshot) {
            lastSnapshot = snapshot;
            lastChange = Date.now();
        }
        const outcomes = rows.map(row => outcomeOf(row.progress));
        if (rows.length > 0 && outcomes.every(Boolean)) {
            if (outcomes.includes("brokeOff")) return "brokeOff";
            if (outcomes.includes("notAccepted")) return "notAccepted";
            return "done";
        }
        const waiting = rows.some(row =>
            row.progress.includes(transfers.offer.waiting)
        );
        if (waiting && Date.now() - waitingSince > ACCEPT_TIMEOUT_MS) {
            fail(
                EXIT.notAccepted,
                `Nobody accepted the offer within ${ACCEPT_TIMEOUT_MS / 60_000} minutes.`
            );
        }
        if (!waiting && Date.now() - lastChange > STALL_TIMEOUT_MS) {
            fail(
                EXIT.brokeOff,
                `No transfer moved for ${STALL_TIMEOUT_MS / 60_000} minutes.`
            );
        }
        await peer.page.waitForTimeout(POLL_INTERVAL_MS);
    }
}

async function send(browser: Browser, token: string, paths: string[]) {
    const { files, folders } = await split(paths);
    const baseURL = process.env.PEERDROP_URL ?? "https://peerdrop.de";
    const [peer, error] = await errorAsValue(
        Peer.open(browser, { settings: {}, directoryPicker: true }, undefined, {
            baseURL,
            locale: "en-US",
        })
    );
    if (error) {
        fail(
            EXIT.usage,
            `PeerDrop at ${baseURL} showed no token: ${error.message}`
        );
    }
    console.log(`Sending from ${peer.token} to ${token.toUpperCase()}.`);
    await checkRecipient(peer, token);

    if (files.length > 0) {
        await peer.sendFilePath(files);
    }
    for (const folder of folders) {
        await peer.sendFolder(folder);
    }
    console.log(
        `${transfers.offer.waiting}: ${token.toUpperCase()} clicks ${transfers.offer.accept} in PeerDrop.`
    );

    const outcome = await follow(peer, token);
    if (outcome === "notAccepted") process.exit(EXIT.notAccepted);
    if (outcome === "brokeOff") process.exit(EXIT.brokeOff);
}

const { token, paths } = parse();
// Playwright kills the browser when the process exits, after a fail() included.
const browser = await chromium.launch({
    handleSIGINT: false,
    handleSIGTERM: false,
});
const SIGNAL_EXIT_CODES = { SIGINT: 130, SIGTERM: 143 } as const;
for (const [signal, code] of Object.entries(SIGNAL_EXIT_CODES)) {
    process.on(signal, () => {
        console.error("Stopped before every transfer arrived.");
        process.exit(code);
    });
}
await send(browser, token, paths);
await browser.close();
