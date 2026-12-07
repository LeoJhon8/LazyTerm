import { useId } from "react";
import { Boxes, Check, MonitorCheck, Terminal } from "lucide-react";
import { useI18n } from "@/i18n";
import { cn } from "@/lib/utils";
import type { ShellInfo } from "@/types/shell";

function ShellIcon({ type }: { type: string }) {
  switch (type) {
    case "powershell": return <MonitorCheck className="size-4 text-blue-500" />;
    case "cmd": return <Terminal className="size-4 text-muted-foreground" />;
    case "bash": return <Terminal className="size-4 text-orange-500" />;
    case "wsl": return <Boxes className="size-4 text-purple-500" />;
    default: return <Terminal className="size-4" />;
  }
}

export function ShellPicker({ shells, value, onChange, showLabel = false }: {
  shells: ShellInfo[];
  value?: string;
  onChange: (value: string) => void;
  showLabel?: boolean;
}) {
  const { t } = useI18n();
  const group = useId();

  return (
    <fieldset className="min-w-0">
      {showLabel ? (
        <legend className="mb-1.5 text-[13px] font-medium leading-5 text-muted-foreground">
          Shell<span className="ml-0.5 text-destructive">*</span>
        </legend>
      ) : (
        <legend className="sr-only">{t("选择终端类型")}</legend>
      )}
      {shells.length > 0 ? (
        <div className="grid grid-cols-2 gap-2">
          {shells.map((shell) => {
            const selected = shell.path === value;
            return (
              <label key={shell.path} className="block min-w-0 cursor-pointer">
                <input
                  type="radio"
                  name={group}
                  value={shell.path}
                  checked={selected}
                  onChange={() => onChange(shell.path)}
                  className="peer sr-only"
                />
                <span className={cn(
                  "flex min-w-0 items-center gap-2 rounded-md border px-3 py-2 text-[13px] font-medium transition-colors",
                  "peer-focus-visible:ring-2 peer-focus-visible:ring-ring",
                  selected ? "border-primary/55 bg-primary/10" : "border-border/60 bg-background/65 hover:border-primary/30 hover:bg-primary/5",
                )}>
                  <span className="shrink-0" aria-hidden="true"><ShellIcon type={shell.icon_type} /></span>
                  <span className="min-w-0 flex-1 truncate">{shell.name}</span>
                  {selected && <Check className="size-3.5 shrink-0 text-primary" aria-hidden="true" />}
                </span>
              </label>
            );
          })}
        </div>
      ) : (
        <p className={cn("text-sm text-muted-foreground", !showLabel && "py-8 text-center")}>
          {t("未检测到可用的终端")}
        </p>
      )}
    </fieldset>
  );
}
