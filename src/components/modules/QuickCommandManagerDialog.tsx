import { HoverTooltip } from "@/components/ui/tooltip";
import {
  useEffect,
  useMemo,
  useState,
  type CSSProperties,
  type FormEvent,
} from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  type DragEndEvent,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  GripVertical,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/i18n";
import { cn } from "@/lib/utils";
import { IS_MOBILE } from "@/lib/platform";
import {
  useQuickCommandsStore,
  type QuickCommand,
} from "@/store/quick-commands";

type EditorState =
  | { mode: "new"; revision: number }
  | { mode: "edit"; commandId: string };

type SortKey = "name" | "createdAt";
type SortDirection = "asc" | "desc";

const LIST_COLUMNS = "grid min-w-0 grid-cols-[1rem_1.25rem_minmax(0,1fr)_minmax(4.5rem,22%)_3.5rem] items-center gap-1.5 px-2";

function ManagerSortButton({
  label,
  description,
  direction,
  disabled,
  onClick,
}: {
  label: string;
  description: string;
  direction?: SortDirection;
  disabled: boolean;
  onClick: () => void;
}) {
  const Icon = direction === "asc" ? ArrowUp : direction === "desc" ? ArrowDown : ArrowUpDown;

  return (
    <HoverTooltip content={description}>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className={cn(
          "h-7 w-fit max-w-full justify-start gap-1 border-0 px-0.5 text-xs [&_svg]:size-3",
          direction ? "text-primary" : "text-muted-foreground",
        )}
        disabled={disabled}
        aria-pressed={direction !== undefined}
        aria-label={description}
        onClick={onClick}
      >
        {label}
        <Icon aria-hidden="true" />
      </Button>
    </HoverTooltip>
  );
}

function SortableManagerRow({
  command,
  selected,
  editing,
  createdAtLabel,
  onSelect,
  onEdit,
  onDelete,
}: {
  command: QuickCommand;
  selected: boolean;
  editing: boolean;
  createdAtLabel: string;
  onSelect: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { t } = useI18n();
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: command.id });
  const style: CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.55 : 1,
    zIndex: isDragging ? 1 : undefined,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn(
        LIST_COLUMNS,
        "relative min-h-12 border-b border-border/45 py-1 transition-colors",
        editing ? "bg-primary/10 shadow-[inset_2px_0_0_var(--primary)]"
          : selected ? "bg-primary/6" : "hover:bg-accent/35",
      )}
    >
      <Checkbox
        checked={selected}
        onCheckedChange={onSelect}
        className="rounded-sm"
        aria-label={t("选择 {name}", { name: command.label })}
      />
      <HoverTooltip content={t("拖动排序")}>
        <button
          type="button"
          className="flex h-7 w-5 cursor-grab touch-none items-center justify-center rounded-sm text-muted-foreground/65 outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring active:cursor-grabbing"
          aria-label={t("拖动排序")}
          {...attributes}
          {...listeners}
        >
          <GripVertical className="size-3.5" aria-hidden="true" />
        </button>
      </HoverTooltip>
      <button
        type="button"
        className="min-w-0 rounded-sm px-0.5 py-0.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onClick={onEdit}
      >
        <span className="block truncate text-[13px] leading-4 font-medium text-foreground">
          {command.label}
        </span>
        <code className="mt-0.5 block truncate font-mono text-xs leading-4 text-muted-foreground">
          {command.command.replace(/\r?\n/g, " · ")}
        </code>
      </button>
      <HoverTooltip content={`${t("创建时间")}：${createdAtLabel}`}>
        <time
          dateTime={new Date(command.createdAt).toISOString()}
          className="min-w-0 px-0.5 text-[11px] leading-4 break-words text-muted-foreground tabular-nums"
        >
          {createdAtLabel}
        </time>
      </HoverTooltip>
      <div className="flex items-center text-muted-foreground">
        <HoverTooltip content={t("编辑")}>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onEdit}
            aria-label={t("编辑")}
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
        </HoverTooltip>
        <HoverTooltip content={t("删除")}>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="hover:bg-destructive/12 hover:text-destructive"
            onClick={onDelete}
            aria-label={t("删除")}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        </HoverTooltip>
      </div>
    </div>
  );
}

export function CommandEditor({
  command,
  mode,
  onSave,
  onCancel,
}: {
  command?: Pick<QuickCommand, "label" | "command">;
  mode: "new" | "edit";
  onSave: (values: { label: string; command: string }) => void;
  onCancel: () => void;
}) {
  const { t } = useI18n();
  const [label, setLabel] = useState(command?.label ?? "");
  const [commandText, setCommandText] = useState(command?.command ?? "");
  const canSave = label.trim().length > 0 && commandText.trim().length > 0;

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSave) return;
    onSave({ label: label.trim(), command: commandText });
  };

  return (
    <form className="flex min-h-full flex-col gap-4 px-4 py-4" onSubmit={handleSubmit}>
      <h3 className="text-sm font-semibold">{mode === "new" ? t("新建命令") : t("编辑快捷命令")}</h3>

      <div className="grid gap-3">
        <div className="grid gap-1.5">
          <Label htmlFor="quick-command-manager-label" className="text-[13px] text-muted-foreground">{t("命令名称")}</Label>
          <Input
            id="quick-command-manager-label"
            value={label}
            onChange={(event) => setLabel(event.target.value)}
            placeholder={t("输入便于识别的名称")}
            className="h-9"
            autoFocus
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="quick-command-manager-command" className="text-[13px] text-muted-foreground">{t("命令")}</Label>
          <Textarea
            id="quick-command-manager-command"
            value={commandText}
            onChange={(event) => setCommandText(event.target.value)}
            placeholder={t("输入命令，支持换行")}
            rows={6}
            spellCheck={false}
            className="min-h-36 resize-y py-2.5 font-mono text-[13px] leading-5 md:text-[13px]"
          />
        </div>
      </div>

      <div className="mt-auto flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          {t("取消")}
        </Button>
        <Button type="submit" size="sm" disabled={!canSave}>
          {t("保存")}
        </Button>
      </div>
    </form>
  );
}

export function QuickCommandManagerDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t, locale } = useI18n();
  const commands = useQuickCommandsStore((state) => state.commands);
  const addCommand = useQuickCommandsStore((state) => state.addCommand);
  const updateCommand = useQuickCommandsStore((state) => state.updateCommand);
  const removeCommands = useQuickCommandsStore((state) => state.removeCommands);
  const reorderCommands = useQuickCommandsStore((state) => state.reorderCommands);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [editorState, setEditorState] = useState<EditorState>({ mode: "new", revision: 0 });
  const [pendingDeleteIds, setPendingDeleteIds] = useState<string[]>([]);
  const [sortState, setSortState] = useState<{
    key: SortKey;
    direction: SortDirection;
  } | null>(null);

  const sortedCommands = useMemo(
    () => [...commands].sort((a, b) => a.order - b.order),
    [commands],
  );
  const filteredCommands = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLocaleLowerCase();
    if (!normalizedQuery) return sortedCommands;

    return sortedCommands.filter((item) =>
      `${item.label}\n${item.command}`.toLocaleLowerCase().includes(normalizedQuery),
    );
  }, [searchQuery, sortedCommands]);
  const editingCommand = editorState.mode === "edit"
    ? commands.find((item) => item.id === editorState.commandId)
    : undefined;
  const allFilteredSelected = filteredCommands.length > 0
    && filteredCommands.every((item) => selectedIds.has(item.id));
  const someFilteredSelected = filteredCommands.some((item) => selectedIds.has(item.id));
  const nameCollator = useMemo(
    () => new Intl.Collator(locale, { numeric: true, sensitivity: "base" }),
    [locale],
  );
  const createdAtFormatter = useMemo(
    () => new Intl.DateTimeFormat(locale, {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }),
    [locale],
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  useEffect(() => {
    const availableIds = new Set(commands.map((item) => item.id));
    setSelectedIds((current) => {
      const next = new Set([...current].filter((id) => availableIds.has(id)));
      return next.size === current.size ? current : next;
    });

    if (editorState.mode === "edit" && !availableIds.has(editorState.commandId)) {
      setEditorState({ mode: "new", revision: 0 });
    }
  }, [commands, editorState]);

  const showFreshNewEditor = () => {
    setEditorState((current) => ({
      mode: "new",
      revision: current.mode === "new" ? current.revision + 1 : 0,
    }));
  };

  const handleOpenChange = (nextOpen: boolean) => {
    onOpenChange(nextOpen);
    if (!nextOpen) {
      setSearchQuery("");
      setSelectedIds(new Set());
      setEditorState({ mode: "new", revision: 0 });
      setPendingDeleteIds([]);
      setSortState(null);
    }
  };

  const toggleSelected = (id: string) => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAllFiltered = () => {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (allFilteredSelected) {
        filteredCommands.forEach((item) => next.delete(item.id));
      } else {
        filteredCommands.forEach((item) => next.add(item.id));
      }
      return next;
    });
  };

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const currentOrder = sortedCommands.map((item) => item.id);
    const oldIndex = currentOrder.indexOf(String(active.id));
    const newIndex = currentOrder.indexOf(String(over.id));
    if (oldIndex < 0 || newIndex < 0) return;
    reorderCommands(arrayMove(currentOrder, oldIndex, newIndex));
    setSortState(null);
  };

  const handleQuickSort = (key: SortKey) => {
    const direction: SortDirection = sortState?.key === key && sortState.direction === "asc"
      ? "desc"
      : "asc";
    const directionMultiplier = direction === "asc" ? 1 : -1;
    const nextOrder = [...sortedCommands].sort((a, b) => {
      const comparison = key === "name"
        ? nameCollator.compare(a.label, b.label)
        : a.createdAt - b.createdAt;

      return comparison === 0
        ? a.order - b.order
        : comparison * directionMultiplier;
    });

    reorderCommands(nextOrder.map((item) => item.id));
    setSortState({ key, direction });
  };

  const handleConfirmDelete = () => {
    removeCommands(pendingDeleteIds);
    setPendingDeleteIds([]);
  };

  return (
    <>
      <Dialog open={open} onOpenChange={handleOpenChange}>
        <DialogContent className={cn(
          "grid h-[min(480px,calc(100dvh-32px))] w-[min(760px,calc(100vw-32px))] max-w-none grid-rows-[auto_minmax(0,1fr)] gap-0 overflow-hidden p-0 [&>button:last-child]:top-3",
          IS_MOBILE && "h-[calc(100dvh-16px)] w-[calc(100vw-16px)]",
        )}>
          <DialogHeader className="border-b border-border/65 px-4 py-4 pr-12">
            <DialogTitle className="text-base leading-5">{t("管理快捷命令")}</DialogTitle>
            <DialogDescription className="sr-only">
              {t("在一处搜索、排序和批量整理你的常用命令。")}
            </DialogDescription>
          </DialogHeader>

          <div className={cn(
            "grid min-h-0 grid-cols-1",
            IS_MOBILE
              ? "grid-rows-[minmax(0,1fr)_minmax(240px,45%)]"
              : "auto-rows-max overflow-y-auto min-[640px]:grid-cols-[minmax(0,1.55fr)_minmax(240px,1fr)] min-[640px]:grid-rows-[minmax(0,1fr)] min-[640px]:overflow-hidden",
          )}>
            <section className="grid min-h-0 min-w-0 grid-rows-[auto_auto_minmax(0,1fr)_auto] px-3 sm:px-4">
              <div className="flex items-center gap-2 pt-3 pb-2">
                <div className="relative min-w-0 flex-1">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                  <Input
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                    placeholder={t("搜索名称或命令...")}
                    aria-label={t("搜索名称或命令...")}
                    className="h-8 pl-8 text-[13px] md:text-[13px]"
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={showFreshNewEditor}
                >
                  <Plus className="h-4 w-4" />
                  {t("新建命令")}
                </Button>
              </div>

              <div className={cn(LIST_COLUMNS, "min-h-8 border-b border-border/65")}>
                <Checkbox
                  checked={allFilteredSelected ? true : someFilteredSelected ? "indeterminate" : false}
                  onCheckedChange={toggleAllFiltered}
                  disabled={filteredCommands.length === 0}
                  className="rounded-sm"
                  aria-label={t("全选当前列表")}
                />
                <span aria-hidden="true" />
                <ManagerSortButton
                  label={t("名称")}
                  description={t("按名称排序")}
                  direction={sortState?.key === "name" ? sortState.direction : undefined}
                  disabled={commands.length < 2}
                  onClick={() => handleQuickSort("name")}
                />
                <ManagerSortButton
                  label={t("创建时间")}
                  description={t("按创建时间排序")}
                  direction={sortState?.key === "createdAt" ? sortState.direction : undefined}
                  disabled={commands.length < 2}
                  onClick={() => handleQuickSort("createdAt")}
                />
              </div>

              <ScrollArea className={cn(
                "min-h-0 min-w-0 [&_[data-radix-scroll-area-viewport]>div]:block!",
                !IS_MOBILE && "max-[639px]:max-h-60",
              )}>
                {filteredCommands.length > 0 ? (
                  <DndContext
                    sensors={sensors}
                    collisionDetection={closestCenter}
                    onDragEnd={handleDragEnd}
                  >
                    <SortableContext
                      items={filteredCommands.map((item) => item.id)}
                      strategy={verticalListSortingStrategy}
                    >
                      <div>
                        {filteredCommands.map((command) => (
                          <SortableManagerRow
                            key={command.id}
                            command={command}
                            selected={selectedIds.has(command.id)}
                            editing={editingCommand?.id === command.id}
                            createdAtLabel={createdAtFormatter.format(command.createdAt)}
                            onSelect={() => toggleSelected(command.id)}
                            onEdit={() => setEditorState({ mode: "edit", commandId: command.id })}
                            onDelete={() => setPendingDeleteIds([command.id])}
                          />
                        ))}
                      </div>
                    </SortableContext>
                  </DndContext>
                ) : (
                  <div className="flex h-full min-h-24 flex-col items-center justify-center px-4 py-4 text-center">
                    <Search className="mb-2 size-6 text-muted-foreground/55" aria-hidden="true" />
                    <p className="text-sm font-medium">
                      {commands.length === 0
                        ? t("还没有快捷命令")
                        : t("暂无匹配的快捷命令")}
                    </p>
                    <p className="mt-1 max-w-64 text-xs leading-5 text-muted-foreground">
                      {commands.length === 0
                        ? t("新建第一条命令，之后就能从工具栏快速发送。")
                        : t("换个关键词，或者新建一条命令。")}
                    </p>
                  </div>
                )}
              </ScrollArea>

              <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-2 border-t border-border/55 px-1 py-1">
                <span className={cn("text-xs text-muted-foreground", selectedIds.size > 0 && "font-medium text-foreground")} aria-live="polite">
                  {selectedIds.size > 0
                    ? t("已选择 {count} 项", { count: selectedIds.size })
                    : t("{count} 条命令", { count: filteredCommands.length })}
                </span>
                {selectedIds.size > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                    onClick={() => setPendingDeleteIds([...selectedIds])}
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                    {t("删除所选")}
                  </Button>
                )}
              </div>
            </section>

            <aside className={cn(
              "min-h-0 min-w-0 border-t border-border/65 bg-muted/20",
              !IS_MOBILE && "min-[640px]:border-t-0 min-[640px]:border-l",
            )}>
              <ScrollArea className="h-full">
                <CommandEditor
                  key={editorState.mode === "new" ? `new-${editorState.revision}` : editorState.commandId}
                  mode={editorState.mode}
                  command={editingCommand}
                  onCancel={showFreshNewEditor}
                  onSave={(values) => {
                    if (editorState.mode === "new") {
                      addCommand(values);
                    } else {
                      updateCommand(editorState.commandId, values);
                    }
                    setSortState(null);
                    showFreshNewEditor();
                  }}
                />
              </ScrollArea>
            </aside>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={pendingDeleteIds.length > 0}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) setPendingDeleteIds([]);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t("确认删除 {count} 条快捷命令？", { count: pendingDeleteIds.length })}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t("删除后无法恢复，请确认是否继续。")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("取消")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={handleConfirmDelete}
            >
              {t("确认删除")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
