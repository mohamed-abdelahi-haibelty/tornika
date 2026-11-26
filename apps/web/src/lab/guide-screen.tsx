"use client";

import { LAB_ROOM_CODE } from "@tornika/protocol/lab";
import { useSyncExternalStore } from "react";
import { Panel } from "@/components/panel";
import { buttonVariants } from "@/components/ui/button";

/**
 * The Arabic guide for the friends who run the device test (`/lab/guide?room=ABC123`,
 * staging only, like the lab). A one-off test sheet, not a player screen: its text is
 * written here rather than in the catalogues.
 */

/** The scenarios of the device protocol, in the order of the platform table. */
const SCENARIOS: readonly { title: string; how: string }[] = [
  { title: "الميكروفون والشاشة مفتوحة", how: "تكلموا بشكل عادي والتطبيق أمامك." },
  {
    title: "الخروج إلى واتساب أو الشاشة الرئيسية",
    how: "افتح واتساب أو ارجع للشاشة الرئيسية، ثم عد إلى الصفحة.",
  },
  { title: "قفل الشاشة", how: "اضغط زر القفل، ثم افتح الهاتف وعد إلى الصفحة." },
  { title: "مكالمة هاتفية", how: "اطلب من شخص أن يتصل بك، رد عليه، ثم أنهِ المكالمة وعد." },
  { title: "الإشعارات أو مركز التحكم", how: "اسحب الإشعارات أو مركز التحكم ثم أغلقه." },
  { title: "السماعات أو البلوتوث", how: "ركّب السماعات أو وصّل سماعة بلوتوث، ثم افصلها." },
  {
    title: "واي فاي ↔ بيانات الهاتف",
    how: "أطفئ الواي فاي ليعمل الهاتف على بيانات الشبكة، ثم أعده.",
  },
  { title: "العودة بعد عدة دقائق", how: "اترك الصفحة في الخلفية وارجع لها بعد 5 دقائق." },
  { title: "إذن الميكروفون", how: "لاحظ هل يطلب الهاتف الإذن مرة أخرى عند العودة." },
  { title: "مستوى الصوت", how: "لاحظ هل الصوت منخفض مثل المكالمة، وهل أزرار الصوت تغيّره." },
];

const noSubscription = () => () => undefined;

export function GuideScreen() {
  const search = useSyncExternalStore(
    noSubscription,
    () => location.search,
    () => null,
  );
  if (search === null) return null;
  const room = (new URLSearchParams(search).get("room") ?? "").toUpperCase();
  const labUrl = LAB_ROOM_CODE.test(room) ? `/lab?room=${room}` : "/lab";

  return (
    <main dir="rtl" lang="ar" className="mx-auto flex min-h-dvh max-w-120 flex-col gap-3 p-4">
      <h1 className="text-h2 text-ink">دليل تجربة الصوت على الهاتف</h1>
      <p className="text-body text-muted">
        شكراً لمساعدتك. نجرب الصوت في اللعبة على هواتف حقيقية. التجربة تأخذ حوالي 30 دقيقة. اشحن
        هاتفك واكتب نسبة البطارية قبل البداية.
      </p>

      <Panel className="flex flex-col gap-2">
        <h2 className="text-title text-ink">1. افتح صفحة التجربة في المتصفح</h2>
        <ol className="flex list-decimal flex-col gap-1 ps-5 text-body text-ink">
          <li>آيفون: افتح الرابط في Safari. أندرويد: افتحه في Chrome.</li>
          <li>اكتب اسمك في خانة Name.</li>
          <li>اضغط Join room ثم Sit (start voice)، واسمح باستعمال الميكروفون.</li>
        </ol>
        {/* A link styled as a button: `Button asChild` always passes Slot two children. */}
        <a href={labUrl} className={buttonVariants()} data-testid="guide-open-lab">
          افتح صفحة التجربة{room === "" ? "" : ` (الغرفة ${room})`}
        </a>
      </Panel>

      <Panel className="flex flex-col gap-2">
        <h2 className="text-title text-ink">2. ثم كرر التجربة من التطبيق المثبّت</h2>
        <ol className="flex list-decimal flex-col gap-1 ps-5 text-body text-ink">
          <li>
            آيفون: وأنت في صفحة التجربة في Safari، اضغط زر المشاركة ثم «إضافة إلى الشاشة الرئيسية».
            اترك «فتح كتطبيق ويب» مفعّلاً إن ظهر، ثم «إضافة».
          </li>
          <li>أندرويد: من قائمة Chrome (⋮) اختر «إضافة إلى الشاشة الرئيسية» أو «تثبيت».</li>
          <li>أغلق المتصفح وافتح الأيقونة الجديدة من الشاشة الرئيسية، ثم أعد الخطوات.</li>
          <li>تحقق في التقرير المنسوخ أن السطر Launch مكتوب فيه installed app.</li>
        </ol>
      </Panel>

      <Panel className="flex flex-col gap-2">
        <h2 className="text-title text-ink">3. الحالات التي نجربها</h2>
        <p className="text-body text-muted">
          جرّب كل حالة مرتين: مرة لمدة 30 ثانية ومرة لمدة 5 دقائق. بعد كل حالة لاحظ: هل سمعت الآخرين؟
          هل سمعوك؟ كم ثانية حتى رجع الصوت؟
        </p>
        <ol className="flex list-decimal flex-col gap-2 ps-5 text-body text-ink">
          {SCENARIOS.map((s) => (
            <li key={s.title}>
              <span className="text-ink">{s.title}</span>
              <span className="block text-small text-muted">{s.how}</span>
            </li>
          ))}
        </ol>
      </Panel>

      <Panel className="flex flex-col gap-2">
        <h2 className="text-title text-ink">4. الشبكة والبطارية</h2>
        <ul className="flex list-disc flex-col gap-1 ps-5 text-body text-ink">
          <li>
            شغّل الصوت دقيقتين على الواي فاي، ثم دقيقتين على بيانات كل شبكة عندك، وانسخ النتائج بعد
            كل مرة.
          </li>
          <li>
            العب 30 دقيقة ومكبر الصوت مفتوح: هل يسمع الآخرون صدى أصواتهم؟ واكتب نسبة البطارية في
            النهاية.
          </li>
        </ul>
      </Panel>

      <Panel className="flex flex-col gap-2">
        <h2 className="text-title text-ink">5. انسخ النتائج وأرسلها</h2>
        <ol className="flex list-decimal flex-col gap-1 ps-5 text-body text-ink">
          <li>بعد كل حالة اضغط Copy results في صفحة التجربة.</li>
          <li>الصق النص في واتساب وأرسله لمنظّم التجربة.</li>
          <li>
            أضف فوقه سطراً واحداً: نوع الهاتف، نسخة النظام (الإعدادات ← عام ← حول)، الشبكة، الحالة،
            المدة، هل سمعت الآخرين، هل سمعوك.
          </li>
        </ol>
        <p className="text-small text-muted" dir="ltr">
          iPhone 15 · iOS 26.1 · Mauritel 4G · قفل الشاشة · 5 min · heard: yes · heard me: no
        </p>
      </Panel>
    </main>
  );
}
