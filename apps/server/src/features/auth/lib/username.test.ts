import { describe, expect, it } from "vitest";
import { checkUsername, normalizeUsername } from "./username";

describe("username rules (Interpretation 18)", () => {
  it("accepts 3 to 20 Latin or Arabic letters, digits and underscores", () => {
    for (const name of ["abc", "Mona_99", "a".repeat(20), "منى", "لاعب_7", "Ali_علي", "x_1"]) {
      expect(checkUsername(name), name).toBe(true);
    }
  });

  it("refuses names shorter than 3 or longer than 20 characters", () => {
    for (const name of ["", "ab", "من", "a".repeat(21), "ب".repeat(21)]) {
      expect(checkUsername(name), name).toBe(false);
    }
  });

  it("refuses spaces, punctuation, emoji and other scripts", () => {
    for (const name of ["mona lisa", "mona-1", "mona.1", "@mona", "mona😀", "Ω_mega", "名字abc"]) {
      expect(checkUsername(name), name).toBe(false);
    }
  });

  it("refuses Arabic-Indic digits and invisible joiners (Western digits only)", () => {
    for (const name of ["منى٢٢", "mo‍na", "mo​na", "منىـ"]) {
      expect(checkUsername(name), name).toBe(false);
    }
  });

  it("refuses the reserved Latin names in any letter case", () => {
    for (const name of ["admin", "ADMIN", "Tornika", "moderator", "Support", "SYSTEM"]) {
      expect(checkUsername(name), name).toBe(false);
    }
  });

  it("refuses admin-like names that contain a reserved word", () => {
    for (const name of ["admin_1", "the_Tornika", "SupportTeam", "system32"]) {
      expect(checkUsername(name), name).toBe(false);
    }
  });

  it("refuses the reserved names in Arabic, whatever the alef form", () => {
    for (const name of [
      "مدير",
      "ادمن",
      "أدمن",
      "إدمن",
      "آدمن",
      "تورنيكا",
      "مشرف",
      "الدعم",
      "دعم_فني",
      "النظام",
    ]) {
      expect(checkUsername(name), name).toBe(false);
    }
  });

  it("folds case for uniqueness and leaves Arabic letters as typed", () => {
    expect(normalizeUsername("Mona_99")).toBe("mona_99");
    expect(normalizeUsername("MONA_99")).toBe(normalizeUsername("mona_99"));
    expect(normalizeUsername("أحمد")).toBe("أحمد");
  });
});
