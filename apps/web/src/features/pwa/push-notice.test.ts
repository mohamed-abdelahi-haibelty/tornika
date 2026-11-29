import { pushNoticeSchema } from "@tornika/protocol";
import { expect, it } from "vitest";
import { noticeTarget, notificationCopy } from "./push-notice";

it("localizes an Arabic invite and links directly to its validated table code", () => {
  const notice = pushNoticeSchema.parse({
    type: "invite",
    from: "seira",
    locale: "ar",
    code: "ABCDEF",
    mode: "2v2",
  });
  expect(notificationCopy(notice)).toEqual({
    title: "يدعوك seira إلى طاولته",
    body: "اضغط للانضمام إلى طاولة seira · 2 ضد 2",
  });
  expect(noticeTarget(notice)).toBe("/r/ABCDEF");
});

it("links friend requests and coin receipts to Friends, showing western digits for coins", () => {
  const request = pushNoticeSchema.parse({ type: "friend.request", locale: "fr", from: "theo" });
  const transfer = pushNoticeSchema.parse({
    type: "transfer.received",
    locale: "ar",
    from: "riku",
    amount: 2000,
  });
  expect(notificationCopy(request).title).toBe("Nouvelle demande d’ami");
  expect(notificationCopy(transfer).body).toContain("2,000");
  expect(noticeTarget(request)).toBe("/?tab=friends");
  expect(noticeTarget(transfer)).toBe("/?tab=friends");
  expect(pushNoticeSchema.safeParse({ type: "chat", locale: "en", from: "theo" }).success).toBe(
    false,
  );
});
