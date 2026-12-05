import type { Peer } from "./peers";
import { expect, test } from "./peers";

/** Opens the site's root address in a new tab of the peer's browser and returns the path that it lands on. */
async function landingPath(peer: Peer) {
    const page = await peer.page.context().newPage();
    await page.goto("/");
    const path = new URL(page.url()).pathname;
    await page.close();
    return path;
}

test("the site opens on the dashboard once a transfer has finished on the device", async ({
    alice,
    bob,
}) => {
    expect(await landingPath(alice)).toBe("/");
    expect(await landingPath(bob)).toBe("/");

    await alice.connectTo(bob);
    await alice.sendFiles({ name: "first.txt", content: "1" });
    await bob.accept("first.txt");
    await expect(alice.row("first.txt")).toContainText("Done");
    await expect(bob.row("first.txt")).toContainText("Done");

    expect(await landingPath(alice)).toBe("/connect");
    expect(await landingPath(bob)).toBe("/connect");
});

test("the site opens on the dashboard once a text has gone through on the device", async ({
    alice,
    bob,
}) => {
    await alice.connectTo(bob);
    await alice.sendText("hello bob");
    await expect(alice.row("hello bob")).toContainText("Sent");
    await expect(bob.row("hello bob")).toContainText(alice.token);

    expect(await landingPath(alice)).toBe("/connect");
    expect(await landingPath(bob)).toBe("/connect");
});

test("a link to the landing page still opens it after a finished transfer", async ({
    alice,
    bob,
}) => {
    await alice.connectTo(bob);
    await alice.sendFiles({ name: "first.txt", content: "1" });
    await bob.accept("first.txt");
    await expect(alice.row("first.txt")).toContainText("Done");

    await alice.page
        .getByRole("link", { name: "Go to the home page" })
        .first()
        .click();

    await expect(alice.page).toHaveURL(/\/$/);
});
