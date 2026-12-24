import { IS_MOBILE } from "@/lib/platform";
import { providerLabel, type BackgroundProvider } from "@/lib/ssh-background";
import { cn } from "@/lib/utils";

interface ProviderChoicesProps {
  name: string;
  value: BackgroundProvider;
  onChange: (provider: BackgroundProvider) => void;
  showAgent?: boolean;
}

export function BackgroundProviderChoices({
  name, value, onChange, showAgent = true,
}: ProviderChoicesProps) {
  const option = (mode: BackgroundProvider) => (
    <label className={cn(
      "selectable-row selection-label inline-flex items-center justify-center whitespace-nowrap rounded-md text-ui font-medium",
      "transition-colors motion-reduce:transition-none has-[:focus-visible]:ring-focus has-[:focus-visible]:ring-ring",
      IS_MOBILE ? "min-h-11 px-2" : "h-8 px-3",
      "cursor-pointer hover:bg-list-hover active:bg-background",
      value === mode && "shadow-sm",
    )}>
      <input className="sr-only" type="radio" name={name} value={mode} checked={value === mode}
        onChange={() => onChange(mode)} />
      {providerLabel(mode)}
    </label>
  );

  return (
    <div className="inline-flex w-fit max-w-full flex-wrap items-center gap-0.5 rounded-lg bg-muted p-0.5 text-muted-foreground">
      {showAgent && option("agent")}
      {option("tmux")}
    </div>
  );
}
