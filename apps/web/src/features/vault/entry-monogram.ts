export type EntryMonogram = {
  letter: string;
  hue: number;
};

const LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;
const HUE_STEPS = 12;

function hostnameOf(url: string): string | null {
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:")
      return null;
    return parsed.hostname.replace(/^www\./, "") || null;
  } catch {
    return null;
  }
}

function firstLetter(value: string): string | null {
  const character = Array.from(value).find((item) =>
    LETTER_OR_DIGIT.test(item),
  );
  return character ? character.toLocaleUpperCase() : null;
}

// FNV-1a keeps the color stable for a site without any lookup or network use.
function hash(value: string): number {
  let result = 0x811c9dc5;
  for (const character of value) {
    result ^= character.codePointAt(0)!;
    result = Math.imul(result, 0x01000193) >>> 0;
  }
  return result;
}

/**
 * Derives a local monogram for an entry. Nothing is fetched: the letter comes
 * from the entry name (or its hostname) and the hue from the hostname.
 */
export function entryMonogram(name: string, url: string): EntryMonogram {
  const hostname = hostnameOf(url);
  const letter =
    firstLetter(name) ?? (hostname ? firstLetter(hostname) : null) ?? "•";
  const seed = (hostname ?? name.trim()).toLocaleLowerCase();
  const hue = (hash(seed) % HUE_STEPS) * (360 / HUE_STEPS);
  return { letter, hue };
}
