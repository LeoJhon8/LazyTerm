import { useState } from "react";
import logo from "../../../src-tauri/icons/LazyTerm-app.svg";
import fallback from "../../../src-tauri/icons/LazyTerm-256.png";

export function AppLogo({ className }: { className: string }) {
  const [source, setSource] = useState<string | null>(logo);

  if (!source) return <span aria-hidden="true">LT</span>;

  return (
    <img
      src={source}
      alt=""
      draggable={false}
      className={`shrink-0 dark:invert ${className}`}
      onError={() => setSource(source === logo ? fallback : null)}
    />
  );
}
