import type { CSSProperties } from "react";
import { entryMonogram } from "./entry-monogram";

// Rendered entirely locally: fetching favicons would disclose saved hostnames
// to the sites themselves or to a third-party icon service.
export function EntryIcon({ name, url }: { name: string; url: string }) {
  const { letter, hue } = entryMonogram(name, url);

  return (
    <div
      className="entry-icon"
      aria-hidden="true"
      style={{ "--icon-hue": hue } as CSSProperties}
    >
      {letter}
    </div>
  );
}
