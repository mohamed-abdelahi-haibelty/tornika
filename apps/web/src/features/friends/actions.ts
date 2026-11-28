import { friendRequestCreatedSchema, type friendRequestSchema } from "@tornika/protocol";
import type { z } from "zod";
import { socialApi } from "./api";
import { refreshFriends } from "./store";

export async function requestFriend(target: z.infer<typeof friendRequestSchema>) {
  const reply = await socialApi(friendRequestCreatedSchema, "/friends/requests", "POST", target);
  if (reply.ok) await refreshFriends();
  return reply;
}
