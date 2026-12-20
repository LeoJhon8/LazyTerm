import { useId } from "react";
import { AppLogo } from "./AppLogo";

export function ConnectionLogo({ phase = "welcome" }: {
  phase?: "welcome" | "approach" | "waiting" | "linked" | "failed";
}) {
  const id = useId();
  const overlay = (
    <g className="welcome-connect">
      <defs>
        <radialGradient id={id}>
          <stop stopColor="currentColor" stopOpacity=".5" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </radialGradient>
      </defs>
      <path className="welcome-connect-bridge" fill="currentColor"
        d="M56 55 Q61 55 66 53.4 L56 74 Q51 74 46 73.4Z" />
      <g className="welcome-connect-light">
        <circle r="20" fill={`url(#${id})`} />
        <circle r="5" fill="currentColor" stroke="var(--background)" strokeWidth="2" />
      </g>
    </g>
  );
  return (
    <div className="welcome-logo-area" data-logo-phase={phase}>
      <AppLogo variant={phase === "welcome" ? "welcome" : "connection"} overlay={overlay}>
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
      </AppLogo>
    </div>
  );
}
