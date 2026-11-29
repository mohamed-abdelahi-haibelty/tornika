import { runInDurableObject } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { expect, it } from "vitest";
import { BUDGET } from "../../../apps/server/src/features/capacity/budgets";
import { capacity } from "../../../apps/server/src/features/capacity/binding";
import {
  actionId,
  eventually,
  guest,
  postCreate,
  randomIp,
  startedTable,
  storedState,
} from "./helpers";

it("rolls usage at UTC midnight and sheds spectator voice before refusing tables", async () => {
  const meter = env.CAPACITY.get(env.CAPACITY.idFromName(crypto.randomUUID()));
  const beforeMidnight = Date.UTC(2026, 10, 28, 23, 59, 59);
  await meter.record({ voiceBytes: BUDGET.voiceBytes * 0.4 }, beforeMidnight);
  expect(await meter.spectatorAudio(beforeMidnight)).toBe(false);
  expect(await meter.canOpenTable(beforeMidnight)).toBe(true);
  const midnight = beforeMidnight + 1000;
  expect(await meter.spectatorAudio(midnight)).toBe(true);
  expect(await meter.canOpenTable(midnight)).toBe(true);
});

it("refuses a new table at the write threshold while an existing table still plays", async () => {
  const match = await startedTable(randomIp());
  const meter = capacity(env);
  await meter.record({ d1Writes: BUDGET.d1Writes * 0.8 });
  try {
    const response = await postCreate({ mode: "1v1" }, randomIp(), guest("Wait"));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ ok: false, code: "CAPACITY_FULL" });
    const active = match.snapA.view.viewer === match.snapA.view.turnSeat ? match.a : match.b;
    active.send({
      type: "action",
      actionId: actionId(),
      baseVersion: match.snapA.version,
      action: { type: "Draw" },
    });
    await eventually(async () => (await storedState(match.code)).version > match.snapA.version);
  } finally {
    await runInDurableObject(meter, (_instance, state) => {
      state.storage.sql.exec("DELETE FROM usage WHERE budget = 'd1Writes'");
    });
    match.a.socket.close();
    match.b.socket.close();
  }
});
