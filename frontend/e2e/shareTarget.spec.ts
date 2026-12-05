import type { Page } from "@playwright/test";
import { contentOf, downloadNamed, expect, test } from "./peers";

interface Share {
    files: { name: string; content: string }[];
    title?: string;
    text?: string;
    url?: string;
}

/** Posts a share to the service worker as another app's share menu does, then waits for the dashboard. */
async function share(page: Page, items: Share) {
    await page.evaluate(async () => {
        await navigator.serviceWorker.ready;
        if (!navigator.serviceWorker.controller) {
            await new Promise(resolve =>
                navigator.serviceWorker.addEventListener(
                    "controllerchange",
                    resolve,
                    { once: true }
                )
            );
        }
    });
    const loaded = page.waitForEvent("load");
    await page.evaluate(({ files, ...fields }) => {
        const form = document.createElement("form");
        form.method = "post";
        form.enctype = "multipart/form-data";
        form.action = "/share-target";
        const input = document.createElement("input");
        input.type = "file";
        input.name = "files";
        const transfer = new DataTransfer();
        for (const { name, content } of files) {
            transfer.items.add(new File([content], name));
        }
        input.files = transfer.files;
        form.append(input);
        for (const [name, value] of Object.entries(fields)) {
            const field = document.createElement("input");
            field.name = name;
            field.value = value;
            form.append(field);
        }
        document.body.append(form);
        form.submit();
    }, items);
    await loaded;
    expect(new URL(page.url()).pathname).toBe("/connect");
}

test.skip(
    ({ browserName }) => browserName !== "chromium",
    "Only Chromium browsers take shares from other apps"
);

/** Asks the service worker as the dashboard does. Returns file names in place of files. */
function ask(page: Page, message: "share:take" | "share:clear") {
    return page.evaluate(
        message =>
            new Promise<{ names: string[]; text: string } | null>(resolve => {
                const channel = new MessageChannel();
                channel.port1.onmessage = event => {
                    const share = event.data as {
                        files: File[];
                        text: string;
                    } | null;
                    resolve(
                        share && {
                            names: share.files.map(file => file.name),
                            text: share.text,
                        }
                    );
                };
                navigator.serviceWorker.controller!.postMessage(message, [
                    channel.port2,
                ]);
            }),
        message
    );
}

test("a shared file reaches the recipient and the link goes into the draft", async ({
    alice,
    bob,
}) => {
    await share(alice.page, {
        files: [{ name: "shared.txt", content: "from another app" }],
        text: "https://example.com/page",
    });
    await expect(alice.textField()).toHaveValue("https://example.com/page");

    await alice.connectTo(bob);
    const download = downloadNamed(bob.page, "shared.txt");
    await alice.page
        .getByRole("button", { name: `Send to ${bob.token}` })
        .click();
    await bob.accept("shared.txt");

    expect(await contentOf(await download)).toBe("from another app");
});

test("the share keeps its files until cleared and hands out its text once", async ({
    alice,
}) => {
    await share(alice.page, {
        files: [
            { name: "one.txt", content: "1" },
            { name: "two.txt", content: "2" },
        ],
        title: "Two notes",
        text: "https://example.com",
        url: "https://example.com",
    });

    // The dashboard takes the text on load and keeps the title out.
    await expect(alice.textField()).toHaveValue("https://example.com");
    expect(await ask(alice.page, "share:take")).toEqual({
        names: ["one.txt", "two.txt"],
        text: "",
    });

    await ask(alice.page, "share:clear");
    expect(await ask(alice.page, "share:take")).toBeNull();
});

test("a share without a file or text leaves nothing waiting", async ({
    alice,
}) => {
    await share(alice.page, { files: [] });

    expect(await ask(alice.page, "share:take")).toBeNull();
});
