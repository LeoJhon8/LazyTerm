import { useId } from "react";
import mark from "../../../src-tauri/icons/LazyTerm.svg";

export function ConnectionLogo({ phase = "welcome" }: {
  phase?: "welcome" | "approach" | "waiting" | "linked" | "failed";
}) {
  const id = useId();
  return (
    <div className="welcome-logo-area" data-logo-phase={phase}>
      <svg className="welcome-logo" viewBox="0 -20 128 128" aria-hidden="true">
        <defs>
          <mask id={`${id}-mark`} maskUnits="userSpaceOnUse" x="0" y="-20" width="128" height="128"
            style={{ maskType: "alpha" }}>
            <image href={mark} y="-20" width="128" height="128" />
          </mask>
          <radialGradient id={id}>
            <stop stopColor="currentColor" stopOpacity=".5" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0" />
          </radialGradient>
        </defs>
        <g mask={`url(#${id}-mark)`} fill="currentColor">
          <rect width="128" height="88" opacity=".36" />
          {phase === "welcome" ? (
            <rect className="welcome-connect-ink" width="128" height="88" />
          ) : (
            <g transform="skewX(-26.04)">
              {/* Align the end of the first stroke with the diagonal cut. */}
              <rect className="connection-left" x="-45" width="128" height="88" />
              <rect className="connection-right" x="83" width="51" height="88" />
            </g>
          )}
        </g>
        <g className="welcome-connect">
          <path className="welcome-connect-bridge" fill="currentColor"
            d="M56 55 Q61 55 66 53.4 L56 74 Q51 74 46 73.4Z" />
          <g className="welcome-connect-light">
            <circle r="20" fill={`url(#${id})`} />
            <circle r="5" fill="currentColor" stroke="var(--background)" strokeWidth="2" />
          </g>
        </g>
      </svg>
    </div>
  );
}
