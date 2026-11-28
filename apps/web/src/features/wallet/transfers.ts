import {
  transferErrorSchema,
  transferResponseSchema,
  type TransferError,
  type TransferRequest,
} from "@tornika/protocol";
import { loadHistory, loadWallet } from "./store";

export async function sendCoins(input: TransferRequest): Promise<{ ok: true } | TransferError> {
  try {
    const response = await fetch("/api/wallet/transfers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    const json: unknown = await response.json();
    if (response.ok && transferResponseSchema.safeParse(json).success) {
      void Promise.all([loadWallet(), loadHistory()]);
      return { ok: true };
    }
    const failure = transferErrorSchema.safeParse(json);
    if (failure.success) return failure.data;
  } catch {
    // The sender can retry the same confirmed transfer ID after a lost reply.
  }
  return { ok: false, code: "INTERNAL" };
}
