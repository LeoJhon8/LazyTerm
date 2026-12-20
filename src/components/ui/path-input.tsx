import type { ComponentProps } from "react";
import { useI18n } from "@/i18n";
import { Button } from "./button";
import { Input } from "./input";

export function PathInput({ onBrowse, ...props }: ComponentProps<typeof Input> & { onBrowse: () => void }) {
  const { t } = useI18n();
  return (
    <div className="flex h-10 min-w-0 items-center rounded-md border border-input bg-background/65 transition-colors hover:border-border focus-within:border-focus-edge focus-within:ring-focus focus-within:ring-ring">
      <Input {...props} className="h-full min-w-0 flex-1 border-0 bg-transparent focus-visible:ring-0" />
      <span aria-hidden="true" className="h-5 w-px shrink-0 bg-border" />
      <Button
        type="button"
        variant="ghost"
        className="mx-0.5 h-8 shrink-0 rounded-sm px-3 text-muted-foreground focus-visible:bg-accent focus-visible:text-foreground focus-visible:ring-0"
        onClick={onBrowse}
      >
        {t("浏览")}
      </Button>
    </div>
  );
}
