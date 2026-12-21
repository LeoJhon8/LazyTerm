import { useId } from "react";
import { Boxes, Check, MonitorCheck, Terminal } from "lucide-react";
import { ListFeedback, type LoadState } from "@/components/ui/feedback";
import { useI18n } from "@/i18n";
import { cn } from "@/lib/utils";
import type { ShellInfo } from "@/types/shell";

function ShellIcon({ type }: { type: string }) {
  switch (type) {
    case "powershell": return <MonitorCheck className="size-4 text-powershell" />;
    case "cmd": return <Terminal className="size-4 text-muted-foreground" />;
    case "bash": return <Terminal className="size-4 text-bash" />;
    case "wsl": return <Boxes className="size-4 text-wsl" />;
    default: return <Terminal className="size-4" />;
  }
}

export function ShellPicker({ state, shells, value, onChange, showLabel = false }: {
  state: LoadState;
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
        <legend className="mb-1.5 text-ui font-medium leading-5 text-foreground">
          Shell<span className="ml-0.5 text-destructive">*</span>
        </legend>
      ) : (
        <legend className="sr-only">{t("选择终端类型")}</legend>
      )}
      {shells.length > 0 && (
        <div className="connection-pair gap-2">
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
                <span data-selected={selected} className={cn(
                  "selectable-row flex min-h-10 min-w-0 items-center gap-2 rounded-md border border-(--connection-divider) px-3 py-2 text-ui font-medium transition-colors pointer-coarse:min-h-11",
                  "peer-focus-visible:outline-focus peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring",
                  !selected && "bg-background hover:bg-accent",
                )}>
                  <span className="selection-icon shrink-0" aria-hidden="true"><ShellIcon type={shell.icon_type} /></span>
                  <span className="selection-label min-w-0 flex-1 truncate" title={shell.name}>{shell.name}</span>
                  {selected && <Check className="size-3.5 shrink-0 text-primary" aria-hidden="true" />}
                </span>
              </label>
            );
          })}
        </div>
      )}
      <ListFeedback state={state} source="shell" empty={shells.length === 0} />
    </fieldset>
  );
}
