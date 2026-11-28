import type { HubServerMessage } from "@tornika/protocol";
import { logError } from "../../lib/log";

export const HUB_USER_HEADER = "X-Tornika-Hub-User";
export const HUB_SESSION_HEADER = "X-Tornika-Hub-Session";

/** Server-side entry to the account's hub. The ID never comes from a socket payload. */
export function userHub(env: Env, userId: string) {
  return env.USER_HUB.get(env.USER_HUB.idFromName(userId));
}

export async function notifyHub(
  env: Env,
  userId: string,
  message: HubServerMessage,
): Promise<void> {
  try {
    await userHub(env, userId).notify(userId, message);
  } catch (error) {
    logError("hub_delivery", {
      userId,
      type: message.type,
      name: error instanceof Error ? error.name : typeof error,
    });
  }
}
