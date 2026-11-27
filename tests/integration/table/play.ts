/** Playing seeded matches through real sockets, shared by the table and stake tests. */
import {
  chooseBotAction,
  createBotMemory,
  createSeededRng,
  firstDealer,
  newMatch,
  rememberEvents,
  type Action,
  type Mode,
  type Projection,
  type Seat,
} from "../../../packages/engine/src/index";
import { createTableResponseSchema } from "../../../packages/protocol/src/api";
import { RATE_LIMITS } from "../../../packages/protocol/src/config";
import {
  actionId,
  type Client,
  createTable,
  eventually,
  guest,
  type Guest,
  join,
  postCreate,
  randomIp,
  sit,
  tableSql,
} from "./helpers";

/** The deal a seeded table makes (the table seeds each step with `seed + version × 2`). */
export function seededDeal(mode: Mode, seed: number) {
  const rng = createSeededRng(seed >>> 0);
  return newMatch({ mode, dealerSeat: firstDealer(rng, mode), rng });
}

/** A table with every seat taken by its own guest socket, seeded, all ready, started. */
export async function seededTable(
  mode: Mode,
  seed: number,
  ip = randomIp(),
  options: { players?: Guest[]; stake?: number } = {},
) {
  const seats: Seat[] = mode === "1v1" ? [0, 1] : [0, 1, 2, 3];
  const players = options.players ?? seats.map((seat) => guest(`P${String(seat)}`));
  const host = players[0];
  if (host === undefined) throw new Error("no host");
  const code =
    options.stake === undefined
      ? await createTable(mode, host, ip)
      : createTableResponseSchema.parse(
          await (await postCreate({ mode, stake: options.stake }, ip, host)).json(),
        ).code;
  // Test runs inject the seed through storage (the create route takes it only with E2E=1).
  await tableSql(code, "UPDATE meta SET seed = ?", seed);
  const clients: Client[] = [];
  const tokens: string[] = [];
  for (const [i, seat] of seats.entries()) {
    const who = players[i];
    if (who === undefined) throw new Error("no player");
    const { client } = await join(code, ip, who);
    tokens.push(await sit(client, seat));
    clients.push(client);
  }
  for (const client of clients) {
    client.send({ type: "ready", actionId: actionId(), value: true });
    await client.next("ack");
  }
  clients[0]?.send({ type: "start", actionId: actionId() });
  for (const client of clients) await client.next("snapshot");
  return { code, ip, players, clients, tokens };
}

export function clientOf(clients: Client[], seat: Seat): Client {
  const client = clients[seat];
  if (client === undefined) throw new Error(`no client for S${String(seat)}`);
  return client;
}

export function latestView(client: Client) {
  if (client.latest === null) throw new Error("no snapshot yet");
  return client.latest;
}

export function withoutSeat(action: Action) {
  switch (action.type) {
    case "PlayCard":
      return action.declareSuit === undefined
        ? { type: action.type, card: action.card }
        : { type: action.type, card: action.card, declareSuit: action.declareSuit };
    case "Draw":
    case "Pass":
    case "CallLastCard":
      return { type: action.type };
  }
}

/** Waits until every client has seen at least `version`. */
export async function allAt(clients: Client[], version: number): Promise<void> {
  await eventually(() =>
    Promise.resolve(clients.every((c) => (c.latest?.version ?? -1) >= version)),
  );
}

const sentAt = new WeakMap<Client, number[]>();

/**
 * Waits until `client` may send without passing the per-socket message limit (a fast
 * scripted 1v1 sends more than the limit allows from one socket).
 */
export async function paced(client: Client): Promise<void> {
  const { count, windowMs } = RATE_LIMITS.socketMessages;
  const recent = (sentAt.get(client) ?? []).filter((at) => at > Date.now() - windowMs);
  const oldest = recent[0];
  // Half the limit: the setup messages (hello, sit, ready, start) count too.
  if (recent.length >= count / 2 && oldest !== undefined) {
    await new Promise((resolve) => setTimeout(resolve, oldest + windowMs - Date.now() + 5));
  }
  sentAt.set(
    client,
    [...recent, Date.now()].filter((at) => at > Date.now() - windowMs),
  );
}

/** Plays the match to the end: the turn seat's own client decides from its own view. */
export async function playToTheEnd(clients: Client[]): Promise<Projection> {
  const rng = createSeededRng(9);
  for (let step = 0; step < 3_000; step++) {
    const view = latestView(clientOf(clients, 0)).view;
    if (view.winner !== null) return view as Projection;
    const client = clientOf(clients, view.turnSeat);
    const own = latestView(client).view as Projection;
    let memory = createBotMemory(own);
    memory = rememberEvents(memory, client.events);
    const action = chooseBotAction({ projection: own, memory }, rng);
    if (action === null) throw new Error("the scripted player had nothing to do");
    await paced(client);
    client.send({
      type: "action",
      actionId: actionId(),
      baseVersion: own.version,
      action: withoutSeat(action),
    });
    await client.next("ack");
    await allAt(clients, own.version + 1);
  }
  throw new Error("the match did not end");
}
