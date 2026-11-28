import { expect, it } from "vitest";
import { readFriendQr, signFriendQr } from "./qr";

it("accepts the signed friend code only before expiry and with its original signature", async () => {
  const { token, expiresAt } = await signFriendQr("test-secret", "account-a", 10);
  expect(await readFriendQr("test-secret", token, expiresAt - 1)).toBe("account-a");
  expect(await readFriendQr("test-secret", token, expiresAt)).toBeNull();
  expect(await readFriendQr("different-secret", token, 10)).toBeNull();
  expect(await readFriendQr("test-secret", "missing-signature", 10)).toBeNull();
  expect(await readFriendQr("test-secret", "payload.*", 10)).toBeNull();
  const invalid = await signFriendQr("test-secret", "", 10);
  expect(await readFriendQr("test-secret", invalid.token, 10)).toBeNull();
  const other = await signFriendQr("test-secret", "account-b", 10);
  const forged = `${other.token.split(".")[0] ?? ""}.${token.split(".")[1] ?? ""}`;
  expect(await readFriendQr("test-secret", forged, 10)).toBeNull();
});
