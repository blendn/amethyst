import { describe, expect, it } from "vitest";
import { entryMonogram } from "./entry-monogram";

describe("entryMonogram", () => {
  it("uses the first letter or digit of the entry name", () => {
    expect(entryMonogram("example account", "").letter).toBe("E");
    expect(entryMonogram("  (work) mail", "").letter).toBe("W");
    expect(entryMonogram("1Password export", "").letter).toBe("1");
    expect(entryMonogram("ünïcode", "").letter).toBe("Ü");
  });

  it("falls back to the hostname and then a neutral mark", () => {
    expect(entryMonogram("★", "https://www.example.com/login").letter).toBe(
      "E",
    );
    expect(entryMonogram("", "not a url").letter).toBe("•");
    expect(entryMonogram("", "javascript:alert(1)").letter).toBe("•");
  });

  it("derives a stable hue per site, ignoring www and path", () => {
    const first = entryMonogram("Work", "https://www.example.com/a");
    const second = entryMonogram("Personal", "https://example.com/b");
    expect(first.hue).toBe(second.hue);
    expect(first.hue).toBeGreaterThanOrEqual(0);
    expect(first.hue).toBeLessThan(360);
    expect(first.hue % 30).toBe(0);
  });

  it("spreads different sites across hues", () => {
    const hues = new Set(
      ["example.com", "example.org", "mail.test", "bank.test", "news.test"].map(
        (host) => entryMonogram("Entry", `https://${host}`).hue,
      ),
    );
    expect(hues.size).toBeGreaterThan(1);
  });
});
