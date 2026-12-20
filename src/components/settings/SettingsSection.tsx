import type { ReactNode } from "react";

export function SettingsSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="settings-heading">{title}</h3>
      <div className="settings-section divide-y overflow-hidden">
        {children}
      </div>
    </section>
  );
}
