import { type Browser, expect, test } from "@playwright/test";
import { messages } from "./catalogues";
import { newPlayer, open } from "./players";
import { seatPlayers, signInAs } from "./table-driver";

const { en, fr } = messages;

async function freshAdmin(browser: Browser) {
  const admin = await newPlayer(browser, "en");
  await open(admin, "/");
  await signInAs(admin, "modfixture");
  expect((await admin.request.get("/api/admin/players")).status()).toBe(403);
  expect((await admin.request.get("/admin")).status()).toBe(403);

  const cdp = await admin.context().newCDPSession(admin);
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
  await open(admin, "/");
  await admin.getByRole("navigation").getByRole("button", { name: en.tabs.profile }).click();
  await admin.getByRole("button", { name: en.about.settings }).click();
  await admin.getByRole("button", { name: en.account.settings.addPasskey }).click();
  await expect(admin.getByText(en.account.settings.passkeyAdded)).toBeVisible();
  await admin.getByRole("button", { name: en.account.settings.signOut, exact: true }).click();
  await admin.getByRole("button", { name: en.account.signIn.button }).click();
  await admin.getByRole("button", { name: en.account.signIn.passkey }).click();
  await expect(admin.getByText("modfixture", { exact: true })).toBeVisible();
  return admin;
}

test("the owner uses a fresh passkey to review a report and suspend its player", async ({
  browser,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "WebAuthn needs Chromium’s virtual authenticator");
  const [admin, [host, target]] = await Promise.all([
    freshAdmin(browser),
    seatPlayers(
      browser,
      "1v1",
      17,
      [
        { name: "reporter", locale: "en", character: "seira" },
        { name: "target", locale: "fr", character: "mika" },
      ],
      { stake: 500 },
    ),
  ]);
  if (host === undefined || target === undefined) throw new Error("two players required");
  await host.page
    .getByRole("button", { name: en.chat.openPlayer.replace("{name}", target.name) })
    .click();
  await host.page.getByRole("button", { name: en.chat.report, exact: true }).click();
  await host.page.getByRole("radio", { name: en.chat.reasons.spam }).check();
  await host.page.getByRole("button", { name: en.chat.sendReport }).click();
  await expect(host.page.getByRole("heading", { name: en.chat.reported })).toBeVisible();

  expect((await admin.goto("/admin"))?.status()).toBe(200);
  await admin
    .getByRole("navigation", { name: "Admin" })
    .getByRole("button", { name: "Reports" })
    .click();
  await admin.getByRole("button", { name: target.name, exact: true }).click();
  await admin.getByRole("button", { name: "Keep player" }).click();
  await expect(admin.getByText(/dismissed/i)).toBeVisible();
  await admin.getByRole("button", { name: "Open player ›" }).click();
  await admin.getByRole("button", { name: "Ban player" }).click();
  await admin.getByLabel("Reason shown to the player").fill("Spam at the table");
  await admin.getByRole("button", { name: "Ban for 7 days" }).click();

  await expect(target.page.getByRole("heading", { name: fr.suspension.title })).toBeVisible();
  await expect(target.page.getByText("Spam at the table")).toBeVisible();
  const session = await target.page.request.get("/api/auth/get-session");
  expect(await session.json()).toBeNull();
  expect((await target.page.request.get("/api/account/me")).status()).toBe(403);
  await target.page.getByRole("button", { name: fr.suspension.privacy }).click();
  await expect(target.page.getByRole("heading", { name: fr.suspension.title })).toHaveCount(0);
  await Promise.all([admin, host.page, target.page].map((page) => page.context().close()));
});
