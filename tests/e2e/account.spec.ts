import { randomInt } from "node:crypto";
import { expect, type Page, test } from "@playwright/test";
import { messages } from "./catalogues.ts";
import { createTable, newPlayer, open } from "./players.ts";
import { seatPlayers, signInAs } from "./table-driver.ts";

const en = messages.en;

function uniqueName(prefix: string): string {
  return `${prefix}_${String(randomInt(1e8))}`;
}

async function me(page: Page): Promise<{ status: number; body: Record<string, unknown> | null }> {
  return page.evaluate(async () => {
    const response = await fetch("/api/account/me", { cache: "no-store" });
    return {
      status: response.status,
      body: response.ok ? ((await response.json()) as Record<string, unknown>) : null,
    };
  });
}

/** A Home tab-bar button. */
function tab(page: Page, name: string) {
  return page.getByRole("navigation").getByRole("button", { name });
}

async function openProfile(page: Page, locale: typeof en = en): Promise<void> {
  await tab(page, locale.tabs.profile).click();
  await expect(page.getByRole("heading", { name: locale.screens.profile.title })).toBeVisible();
}

test.describe("accounts", () => {
  test("every sign-in method is offered, and Create account checks the username as it is typed", async ({
    browser,
  }) => {
    const taken = uniqueName("taken");
    const other = await newPlayer(browser, "en");
    await open(other, "/");
    await signInAs(other, taken);

    const page = await newPlayer(browser, "en");
    await open(page, "/");
    await page.getByRole("button", { name: en.account.signIn.button }).click();
    const sheet = page.getByRole("dialog");
    await expect(sheet.getByRole("heading", { name: "Sign in to Tornika" })).toBeVisible();
    await expect(sheet.getByRole("button", { name: en.account.signIn.google })).toBeVisible();
    await expect(sheet.getByRole("button", { name: en.account.signIn.passkey })).toBeVisible();
    await sheet.getByRole("button", { name: en.account.signIn.create }).click();

    await expect(page.getByRole("heading", { name: en.account.create.title })).toBeVisible();
    const field = page.getByLabel(en.account.create.username);
    const submit = page.getByRole("button", { name: en.account.create.submit });
    await field.fill("ab");
    await expect(page.getByText(en.account.create.rules)).toBeVisible();
    await field.fill("admin_9");
    await expect(page.getByText(en.account.usernameInvalid)).toBeVisible();
    await field.fill(taken.toUpperCase());
    await expect(page.getByText(en.account.usernameTaken)).toBeVisible();
    await expect(submit).toBeDisabled();
    await field.fill(uniqueName("free"));
    await expect(page.getByText(en.account.create.available)).toBeVisible();
    await expect(submit).toBeEnabled();
  });

  test("the username field keeps focus while the live check answers", async ({ browser }) => {
    const page = await newPlayer(browser, "en");
    await open(page, "/");
    await page.getByRole("button", { name: en.account.signIn.button }).click();
    await page.getByRole("dialog").getByRole("button", { name: en.account.signIn.create }).click();
    const field = page.getByLabel(en.account.create.username);
    const name = uniqueName("typing");
    await field.click();
    await page.keyboard.type(name);
    // The green check appearing used to rebuild the field, dropping focus (and the keyboard).
    await expect(page.getByText(en.account.create.available)).toBeVisible();
    await expect(field).toBeFocused();
    await page.keyboard.type("x");
    await expect(field).toHaveValue(`${name}x`);
    await expect(field).toBeFocused();
  });

  test("a new phone chooses between signing in and playing as a guest", async ({ browser }) => {
    const page = await newPlayer(browser, "en", false);
    await open(page, "/");
    await expect(page.getByRole("heading", { level: 1, name: en.welcome.title })).toBeVisible();

    // Guest: the character comes next, and back returns to the choice.
    await page.getByRole("button", { name: en.welcome.guest }).click();
    await expect(page.getByRole("heading", { name: en.character.title })).toBeVisible();
    await page.getByRole("button", { name: en.common.back }).click();

    // Sign in: the usual sign-in methods; a signed-in device then lands on Home.
    await page.getByRole("button", { name: en.welcome.signIn }).click();
    const sheet = page.getByRole("dialog");
    await expect(sheet.getByRole("button", { name: en.account.signIn.google })).toBeVisible();
    await expect(sheet.getByRole("button", { name: en.account.signIn.passkey })).toBeVisible();
    await signInAs(page, uniqueName("welcome"));
    await open(page, "/");
    await expect(tab(page, en.tabs.profile)).toBeVisible();
    await expect(page.getByRole("heading", { name: en.welcome.title })).toHaveCount(0);
  });

  test("a new phone opening an invite link can sign in instead of naming a guest", async ({
    browser,
  }) => {
    const host = await newPlayer(browser, "en");
    await open(host, "/");
    const code = await createTable(host, "1v1");

    const friend = await newPlayer(browser, "en", false);
    await open(friend, `/r/${code}`);
    await expect(friend.getByText(en.guest.invited)).toBeVisible();
    await friend.getByRole("button", { name: en.guest.signIn }).click();
    await expect(
      friend.getByRole("dialog").getByRole("button", { name: en.account.signIn.passkey }),
    ).toBeVisible();
    // Back from signing in (Google returns to this same link), the account goes to the table.
    await signInAs(friend, uniqueName("linked"));
    await open(friend, `/r/${code}`);
    await expect(friend.getByRole("button", { name: en.lobby.sit })).toBeVisible();
    await expect(friend.getByText(en.guest.invited)).toBeHidden();
  });

  test("an account opening an invite link joins as the account, not as a guest", async ({
    browser,
  }) => {
    const host = await newPlayer(browser, "en");
    await open(host, "/");
    const code = await createTable(host, "1v1");

    const friend = await newPlayer(browser, "en");
    await open(friend, "/");
    await signInAs(friend, uniqueName("friend"));
    await open(friend, `/r/${code}`);
    await expect(friend.getByRole("button", { name: en.lobby.sit })).toBeVisible();
    await expect(friend.getByText(en.guest.invited)).toBeHidden();
    await expect(friend.getByText(/Playing as a guest/)).toBeHidden();
  });

  test("a guest seated at a table signs up and stays in the same seat with the same user", async ({
    browser,
  }) => {
    const players = await seatPlayers(browser, "1v1", 7, [
      { locale: "en", name: "Layla", character: "noor" },
      { locale: "en", name: "Omar", character: "kai" },
    ]);
    const host = players[0]?.page;
    if (host === undefined) throw new Error("no host");
    const before = await me(host);
    expect(before.body).toMatchObject({ guest: true });

    const name = uniqueName("layla");
    await signInAs(host, name);
    // Launching again goes straight back to the held seat (P15), now as the account.
    await host.reload();
    await expect(host.locator("[data-version]")).toBeVisible();
    await expect(host.getByRole("group", { name: en.table.hand })).toBeVisible();
    const after = await me(host);
    expect(after.body).toMatchObject({
      userId: before.body?.["userId"],
      guest: false,
      username: name,
    });
  });

  test("the language saved on the profile follows the account to a new phone", async ({
    browser,
  }) => {
    const name = uniqueName("lang");
    const first = await newPlayer(browser, "en");
    await open(first, "/");
    await signInAs(first, name);
    await first.reload();
    await openProfile(first);
    await expect(first.getByText(`@${name}`)).toBeVisible();
    await first.getByRole("button", { name: en.account.profile.edit }).click();
    await first.getByRole("radio", { name: "Français" }).click();
    await first.getByRole("button", { name: en.account.edit.save }).click();
    await expect(tab(first, messages.fr.tabs.profile)).toBeVisible();

    const second = await newPlayer(browser, "en");
    await open(second, "/");
    await signInAs(second, name);
    await second.reload();
    await expect(tab(second, messages.fr.tabs.profile)).toBeVisible();
    await expect(second.locator("html")).toHaveAttribute("lang", "fr");
  });

  test("signing out returns to a guest, and deleting the account removes it", async ({
    browser,
  }) => {
    const page = await newPlayer(browser, "en");
    await open(page, "/");
    await signInAs(page, uniqueName("bye"));
    await page.reload();
    await openProfile(page);
    await page.getByRole("button", { name: en.about.settings }).click();
    await page.getByRole("button", { name: en.account.settings.signOut, exact: true }).click();
    await expect(page.getByRole("button", { name: en.account.signIn.button })).toBeVisible();
    expect((await me(page)).status).toBe(401);

    await signInAs(page, uniqueName("bye"));
    await page.reload();
    await openProfile(page);
    await page.getByRole("button", { name: en.about.settings }).click();
    await page.getByRole("button", { name: en.account.delete.submit }).click();
    const dialog = page.getByRole("alertdialog");
    const confirm = dialog.getByRole("button", { name: en.account.delete.submit });
    await expect(confirm).toBeDisabled();
    await dialog.getByLabel(en.account.delete.confirmLabel).fill("DELETE");
    await confirm.click();
    await expect(page.getByText(en.account.delete.done)).toBeVisible();
    await expect(page.getByRole("button", { name: en.account.signIn.button })).toBeVisible();
    expect((await me(page)).status).toBe(401);
  });

  test("a passkey creates an account from a guest and signs it in again", async ({
    browser,
    browserName,
  }) => {
    // Only Chromium offers a virtual authenticator to drive WebAuthn in a test.
    test.skip(browserName !== "chromium", "WebAuthn needs Chromium's virtual authenticator");
    const page = await newPlayer(browser, "en");
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("WebAuthn.enable");
    await cdp.send("WebAuthn.addVirtualAuthenticator", {
      options: {
        protocol: "ctap2",
        transport: "internal",
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    });
    await open(page, "/");
    const name = uniqueName("pk");
    await page.getByRole("button", { name: en.account.signIn.button }).click();
    await page.getByRole("button", { name: en.account.signIn.create }).click();
    await page.getByLabel(en.account.create.username).fill(name);
    await expect(page.getByText(en.account.create.available)).toBeVisible();
    await page.getByRole("button", { name: en.account.create.submit }).click();
    await expect(page.getByText(name, { exact: true })).toBeVisible();
    const created = await me(page);
    expect(created.body).toMatchObject({ guest: false, username: name });

    await openProfile(page);
    await page.getByRole("button", { name: en.about.settings }).click();
    await page.getByRole("button", { name: en.account.settings.signOut, exact: true }).click();
    await page.getByRole("button", { name: en.account.signIn.button }).click();
    await page.getByRole("button", { name: en.account.signIn.passkey }).click();
    await expect(page.getByText(name, { exact: true })).toBeVisible();
    expect((await me(page)).body).toMatchObject({ userId: created.body?.["userId"] });
  });
});
