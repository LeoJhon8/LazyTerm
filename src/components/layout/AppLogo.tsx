import { useId, useState, type ReactNode } from "react";
import logo from "../../../src-tauri/icons/LazyTerm.svg";
import fallback from "../../../src-tauri/icons/LazyTerm-256.png";

type LogoVariant = "titlebar" | "compact" | "about" | "dialog" | "welcome" | "connection";

interface AppLogoProps {
  variant: LogoVariant;
  /** Connection phases paint inside the mark, with a light and bridge above it. */
  children?: ReactNode;
  overlay?: ReactNode;
}

export function AppLogo({ variant, children, overlay }: AppLogoProps) {
  const maskId = useId();
  const [source, setSource] = useState<string | null>(logo);

  return (
    <svg className={`app-logo app-logo--${variant}`} viewBox="0 -20 128 128" aria-hidden="true">
      {source ? (
        <>
          <defs>
            <mask id={maskId} maskUnits="userSpaceOnUse" x="0" y="-20" width="128" height="128"
              style={{ maskType: "alpha" }}>
              <image href={source} y="-20" width="128" height="128"
                onError={() => setSource(source === logo ? fallback : null)} />
            </mask>
          </defs>
          <g mask={`url(#${maskId})`} fill="currentColor">
            {children ?? <rect width="128" height="88" />}
          </g>
          {overlay}
        </>
      ) : (
        <text x="64" y="44" textAnchor="middle" dominantBaseline="central" fontSize="80" fill="currentColor">LT</text>
      )}
    </svg>
  );
}
