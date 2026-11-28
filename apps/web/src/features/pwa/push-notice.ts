/// <reference lib="webworker" />

import { pushNoticeSchema, type PushNotice } from "@tornika/protocol";
import { createTranslator } from "use-intl/core";
import { table as arTable, push as ar } from "../../i18n/ar.json";
import { table as enTable, push as en } from "../../i18n/en.json";
import { table as frTable, push as fr } from "../../i18n/fr.json";

const messages = { ar, en, fr };
const modes = { ar: arTable.modes, en: enTable.modes, fr: frTable.modes };

export function noticeTarget(notice: PushNotice): string {
  return notice.type === "invite" ? `/r/${notice.code}` : "/?tab=friends";
}

export function notificationCopy(notice: PushNotice): { title: string; body: string } {
  const t = createTranslator({
    locale: `${notice.locale}-u-nu-latn`,
    messages: messages[notice.locale],
  });
  const from = notice.from;
  switch (notice.type) {
    case "invite":
      return {
        title: t("inviteTitle", { from }),
        body: t("inviteBody", {
          from,
          mode: modes[notice.locale][notice.mode === "1v1" ? "oneVsOne" : "twoVsTwo"],
        }),
      };
    case "friend.request":
      return { title: t("requestTitle"), body: t("requestBody", { from }) };
    case "transfer.received":
      return {
        title: t("transferTitle"),
        body: t("transferBody", { from, amount: notice.amount }),
      };
  }
}

export function addPushListeners(worker: ServiceWorkerGlobalScope): void {
  worker.addEventListener("push", (event) => {
    let data: unknown;
    try {
      data = event.data?.json();
    } catch {
      return;
    }
    const notice = pushNoticeSchema.safeParse(data);
    if (!notice.success) return;
    const { title, body } = notificationCopy(notice.data);
    event.waitUntil(
      worker.registration.showNotification(title, {
        body,
        lang: notice.data.locale,
        dir: notice.data.locale === "ar" ? "rtl" : "ltr",
        icon: "/icons/icon-192.png",
        data: notice.data,
      }),
    );
  });

  worker.addEventListener("notificationclick", (event) => {
    const notice = pushNoticeSchema.safeParse(event.notification.data);
    if (!notice.success) return;
    event.notification.close();
    // Open an entry page so an existing in-memory match stays open in its original tab.
    event.waitUntil(worker.clients.openWindow(noticeTarget(notice.data)));
  });
}
