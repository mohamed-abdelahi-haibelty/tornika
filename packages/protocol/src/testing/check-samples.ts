import { describe, expect, it } from "vitest";

/** A valid example of one message type. */
export interface Sample {
  message: Record<string, unknown>;
  /** Keys that may be left out. */
  optional?: string[];
}

/**
 * For each sample: the schema accepts it, and refuses it with a wrong `type`, with an
 * extra field, and without any one of its required fields.
 */
export function checkSamples(
  name: string,
  schema: { safeParse: (value: unknown) => { success: boolean } },
  samples: Record<string, Sample>,
): void {
  describe(name, () => {
    for (const [type, { message, optional = [] }] of Object.entries(samples)) {
      it(`${type}: accepts a valid message and refuses a wrong type, a missing field or an extra field`, () => {
        expect(schema.safeParse(message).success).toBe(true);
        expect(schema.safeParse({ ...message, type: "nope" }).success).toBe(false);
        expect(schema.safeParse({ ...message, extra: 1 }).success).toBe(false);
        for (const key of Object.keys(message)) {
          if (key === "type") continue;
          const without = Object.fromEntries(Object.entries(message).filter(([k]) => k !== key));
          expect(schema.safeParse(without).success, `without ${key}`).toBe(optional.includes(key));
        }
      });
    }
  });
}
