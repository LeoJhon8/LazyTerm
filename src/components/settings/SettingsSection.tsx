import type { ReactNode } from "react";

export function SettingsSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-1">
      <h3 className="mb-1 px-3 text-xs font-medium tracking-wide text-muted-foreground">{title}</h3>
      <div className="settings-section divide-y divide-border/30 overflow-hidden">
        {children}
      </div>
    </section>
  );
}
