import { useRef, useState } from "react";
import { Copy, EllipsisVertical, Pencil, Plus, Send, Trash2 } from "lucide-react";
import { writeText } from "@tauri-apps/plugin-clipboard-manager";
import { Button } from "@/components/ui/button";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from "@/components/ui/context-menu";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/components/ui/toast";
import { useI18n } from "@/i18n";
import { IS_ANDROID } from "@/lib/platform";
import { useQuickCommandsStore } from "@/store/quick-commands";
import { CommandEditor } from "./QuickCommandManagerDialog";

export function MobileHistoryRow({ command, onSend, onSendAll, onRemove }: {
  command: string;
  onSend: (value: string) => void;
  onSendAll: () => void;
  onRemove: () => void;
}) {
  const { t } = useI18n();
  const [editor, setEditor] = useState<"run" | "save" | null>(null);
  const [draft, setDraft] = useState(command);
  const menuOpened = useRef(false);

  const copy = async () => {
    try {
      await writeText(command);
      toast.success(t("已复制到剪贴板"));
    } catch {
      toast.error(t("复制失败"));
    }
  };

  return (
    <>
      <ContextMenu onOpenChange={(open) => { if (open) menuOpened.current = true; }}>
        <ContextMenuTrigger asChild>
          <div className="flex min-h-11 items-center border-b border-(--mobile-divider)">
            <button
              type="button"
              className="mobile-history-command min-h-11 min-w-0 flex-1 select-none rounded-md px-2 text-left"
              onPointerDown={() => { menuOpened.current = false; }}
              onClick={() => {
                if (!menuOpened.current) onSend(command);
              }}
              onKeyDown={() => { menuOpened.current = false; }}
            >
              <code className="line-clamp-2 break-all font-mono text-xs">{command}</code>
            </button>
            <Button
              type="button" variant="ghost" size="icon" className="size-11 shrink-0"
              aria-label={t("更多")}
              onClick={(event) => {
                const bounds = event.currentTarget.getBoundingClientRect();
                event.currentTarget.dispatchEvent(new MouseEvent("contextmenu", {
                  bubbles: true, cancelable: true, clientX: bounds.left, clientY: bounds.bottom,
                }));
              }}
            >
              <EllipsisVertical />
            </Button>
          </div>
        </ContextMenuTrigger>
        <ContextMenuContent className="max-h-[80dvh] w-52 overflow-y-auto [&_[role=menuitem]]:min-h-11 [&_[role=menuitem]]:gap-2 [&_svg]:size-4">
          {IS_ANDROID && (
            <>
              <ContextMenuItem onSelect={() => void copy()}><Copy />{t("复制到剪贴板")}</ContextMenuItem>
              <ContextMenuItem onSelect={() => { setDraft(command); setEditor("run"); }}>
                <Pencil />{t("编辑后执行")}
              </ContextMenuItem>
              <ContextMenuItem onSelect={() => setEditor("save")}><Plus />{t("添加快捷命令")}</ContextMenuItem>
              <ContextMenuSeparator />
            </>
          )}
          <ContextMenuItem onSelect={onSendAll}><Send />{t("发送到全部")}</ContextMenuItem>
          <ContextMenuItem variant="destructive" onSelect={onRemove}><Trash2 />{t("删除此条")}</ContextMenuItem>
        </ContextMenuContent>
      </ContextMenu>
      {editor && (
        <Dialog open onOpenChange={(open) => { if (!open) setEditor(null); }}>
          <DialogContent className="w-[calc(100vw-24px)] gap-3 p-4">
            <DialogTitle className={editor === "save" ? "sr-only" : "pr-9"}>{editor === "save" ? t("添加快捷命令") : t("编辑后执行")}</DialogTitle>
            {editor === "save" ? (
              <CommandEditor
                mode="new"
                command={{ label: "", command }}
                onCancel={() => setEditor(null)}
                onSave={(values) => {
                  useQuickCommandsStore.getState().addCommand(values);
                  setEditor(null);
                  toast.success(t("已保存"));
                }}
              />
            ) : (
              <>
                <Textarea
                  value={draft} onChange={(event) => setDraft(event.target.value)}
                  className="min-h-24 font-mono" aria-label={t("命令")}
                  autoCapitalize="none" autoCorrect="off" spellCheck={false}
                />
                <div className="flex justify-end gap-2">
                  <Button variant="outline" onClick={() => setEditor(null)}>{t("取消")}</Button>
                  <Button disabled={!draft.trim()} onClick={() => onSend(draft)}>{t("执行命令")}</Button>
                </div>
              </>
            )}
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
