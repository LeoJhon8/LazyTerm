import { AppLogo } from "@/components/layout/AppLogo";
import { IS_DESKTOP } from "@/lib/platform";
import { cn } from "@/lib/utils";

export const dialogOverlayStyle = cn(
  "fixed inset-0 z-50 backdrop-blur-sm duration-150 motion-reduce:animate-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0",
  IS_DESKTOP ? "desktop-dialog-overlay" : "mobile-dialog-overlay",
);

export const dialogContentStyle = cn(
  "fixed left-[50%] top-[50%] z-50 grid w-full max-w-lg translate-x-[-50%] translate-y-[-50%] floating-surface gap-5 rounded-xl border p-6",
  "max-h-[calc(100dvh-16px)] overflow-y-auto duration-150 motion-reduce:animate-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-98 data-[state=open]:zoom-in-98",
  IS_DESKTOP ? "desktop-dialog" : "mobile-dialog",
);

export const dialogTitleStyle = "text-base font-semibold leading-6 tracking-normal text-foreground";

export const panelHeaderStyle = cn(
  "dialog-section shrink-0 border-b py-4",
  IS_DESKTOP ? "pl-5 pr-14" : "pl-4 pr-12",
);

export function DialogMark() {
  return <AppLogo variant="dialog" />;
}
