import { describe, expect, it } from "vitest";
import { textDirection } from "./text-direction";

describe("textDirection", () => {
  it("reads Arabic right to left and everything else left to right", () => {
    expect(textDirection("منى_7")).toBe("rtl");
    expect(textDirection("Ali_علي")).toBe("rtl");
    expect(textDirection("yuki_99")).toBe("ltr");
    expect(textDirection("")).toBe("ltr");
  });
});
