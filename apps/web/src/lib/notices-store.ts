import { create } from "zustand";
import type { MessageKey } from "@/lib/errors";

/** A banner raised by an error (for example `CAPACITY_REACHED`), shown at the top of Home. */
export const useNotices = create<{ banner: MessageKey | null }>()(() => ({ banner: null }));
