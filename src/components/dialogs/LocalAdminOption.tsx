import { useId } from "react";
import { ShieldAlert } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useI18n } from "@/i18n";

export function LocalAdminOption({ checked, onCheckedChange }: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  const id = useId();
  const { t } = useI18n();

  return (
    <div className="flex items-center gap-3 border-t border-border/60 pt-2">
      <Label htmlFor={id} className="flex min-h-8 min-w-0 flex-1 cursor-pointer items-center gap-2 text-[13px] leading-5">
        <ShieldAlert className="size-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
        {t("以管理员身份运行")}
      </Label>
      <Switch id={id} checked={checked} onCheckedChange={onCheckedChange} />
    </div>
  );
}
