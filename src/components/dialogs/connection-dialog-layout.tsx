import type { ComponentProps, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useI18n } from "@/i18n";
import { cn } from "@/lib/utils";

export type SubmitLabel = "立即创建" | "连接" | "保存" | "保存修改";

export function ConnectionDialogContent({
  title,
  className,
  children,
  ...props
}: ComponentProps<typeof DialogContent> & { title: string }) {
  return (
    <DialogContent
      className={cn(
        "max-h-[calc(100dvh-24px)] w-[calc(100%_-_24px)] grid-rows-[auto_minmax(0,1fr)] gap-0 overflow-hidden p-0 [&>button:last-child]:top-3",
        className,
      )}
      {...props}
    >
      <DialogHeader className="border-b border-border/60 py-4 pr-12 pl-4 min-[560px]:pl-5">
        <DialogTitle className="text-base leading-5">{title}</DialogTitle>
      </DialogHeader>
      {children}
    </DialogContent>
  );
}

export function ConnectionDialogPanels({ sidebar, children }: { sidebar?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-0 flex-col min-[560px]:flex-row">
      {sidebar}
      <div className="flex min-h-0 min-w-0 flex-1 flex-col">{children}</div>
    </div>
  );
}

type ConnectionFormLayoutProps = {
  children: ReactNode;
  submitLabel: SubmitLabel;
  disabled?: boolean;
  secondaryAction?: ReactNode;
} & (
  | { onSubmit: () => void; onAction?: never }
  | { onAction: () => void; onSubmit?: never }
);

export function ConnectionFormLayout({
  children,
  submitLabel,
  disabled,
  secondaryAction,
  onSubmit,
  onAction,
}: ConnectionFormLayoutProps) {
  const { t } = useI18n();
  const Root = onSubmit ? "form" : "div";

  return (
    <Root
      className="grid min-h-0 min-w-0 flex-1 grid-rows-[minmax(0,1fr)_auto]"
      onSubmit={onSubmit && ((event) => {
        event.preventDefault();
        onSubmit();
      })}
    >
      <div className="min-h-0 min-w-0 overflow-y-auto px-4 py-4 min-[560px]:px-5">
        <div className="grid min-w-0 gap-3">{children}</div>
      </div>
      <DialogFooter className="flex-row flex-wrap items-center justify-end border-t border-border/60 px-4 py-3 min-[560px]:px-5">
        {secondaryAction && <div className="mr-auto">{secondaryAction}</div>}
        <div className="ml-auto flex items-center gap-2">
          <DialogClose asChild>
            <Button type="button" variant="outline">{t("取消")}</Button>
          </DialogClose>
          <Button type={onSubmit ? "submit" : "button"} disabled={disabled} onClick={onAction}>
            {t(submitLabel)}
          </Button>
        </div>
      </DialogFooter>
    </Root>
  );
}
