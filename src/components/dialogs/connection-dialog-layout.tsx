import type { ComponentProps, ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { DialogClose, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { panelHeaderStyle } from "@/components/ui/dialog-shared";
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
        "connection-dialog h-[688px] max-h-[calc(100dvh-24px)] w-[min(var(--connection-width),100%_-_24px)] max-w-none grid-cols-1 grid-rows-[auto_minmax(0,1fr)] gap-0 overflow-hidden p-0",
        className,
      )}
      {...props}
    >
      <DialogHeader className={panelHeaderStyle}>
        <DialogTitle>{title}</DialogTitle>
      </DialogHeader>
      {children}
    </DialogContent>
  );
}

export function ConnectionEntryDialogContent({ title, sidebar, children }: {
  title: string;
  sidebar?: ReactNode;
  children: ReactNode;
}) {
  return (
    <ConnectionDialogContent title={title} className="connection-entry-dialog">
      <div className="flex min-h-0 flex-col min-[560px]:flex-row">
        {sidebar}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">{children}</div>
      </div>
    </ConnectionDialogContent>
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
      <div className="connection-fields min-h-0 min-w-0 overflow-y-auto p-4 min-[560px]:p-5">
        <div className="grid min-w-0 grid-cols-1 gap-3">{children}</div>
      </div>
      <DialogFooter className="dialog-section flex-row flex-wrap items-center justify-end border-t px-4 py-3 min-[560px]:px-5">
        {secondaryAction && <div className="mr-auto">{secondaryAction}</div>}
        <div className="connection-actions ml-auto flex max-w-full items-center gap-2">
          <DialogClose asChild>
            <Button type="button" variant="outline" className="bg-popover">{t("取消")}</Button>
          </DialogClose>
          <Button type={onSubmit ? "submit" : "button"} className="shadow-none" disabled={disabled} onClick={onAction}>
            {t(submitLabel)}
          </Button>
        </div>
      </DialogFooter>
    </Root>
  );
}
