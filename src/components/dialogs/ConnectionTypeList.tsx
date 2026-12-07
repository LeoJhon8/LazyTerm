import {
  DndContext,
  MouseSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useI18n } from "@/i18n";
import { cn } from "@/lib/utils";
import { useConnectionTypeOrderStore, type ConnectionTypeId } from "@/store/connection-type-order";
import type { ConnectionTypeOption } from "./connection-type-options";

function SortableConnectionTypeButton<T extends ConnectionTypeId>({
  option,
  selected,
  onSelect,
  compact,
}: {
  option: ConnectionTypeOption<T>;
  selected: boolean;
  onSelect: (type: T) => void;
  compact: boolean;
}) {
  const { t } = useI18n();
  const {
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: option.type });

  return (
    <button
      ref={setNodeRef}
      type="button"
      aria-pressed={selected}
      onClick={() => onSelect(option.type)}
      {...listeners}
      className={cn(
        "flex w-full min-w-0 cursor-grab select-none items-center rounded-md px-2 text-[13px] font-medium transition-colors active:cursor-grabbing [&>svg]:shrink-0",
        compact ? "min-h-9 gap-2 py-1.5 pointer-coarse:min-h-11" : "gap-2.5 py-2",
        selected
          ? (compact ? "bg-primary/10 text-foreground" : "bg-accent/80 text-accent-foreground")
          : "text-muted-foreground hover:bg-accent/30 hover:text-foreground",
        isDragging && "opacity-70 shadow-sm",
      )}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
      }}
    >
      {option.icon}
      <span className={compact ? "min-w-0 text-left leading-4" : "truncate"}>{t(option.labelKey)}</span>
    </button>
  );
}

export function ConnectionTypeList<T extends ConnectionTypeId>({
  options,
  selectedType,
  onSelect,
  compact = false,
}: {
  options: Array<ConnectionTypeOption<T>>;
  selectedType: T;
  onSelect: (type: T) => void;
  compact?: boolean;
}) {
  const { t } = useI18n();
  const connectionTypeOrder = useConnectionTypeOrderStore((state) => state.connectionTypeOrder);
  const reorderConnectionTypes = useConnectionTypeOrderStore((state) => state.reorderConnectionTypes);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 5 } }),
  );
  const optionMap = new Map(options.map((option) => [option.type, option]));
  const orderedOptions = connectionTypeOrder
    .filter((type): type is T => optionMap.has(type as T))
    .map((type) => optionMap.get(type as T)!);
  const orderedIds = orderedOptions.map((option) => option.type);

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) {
      return;
    }

    const oldIndex = orderedIds.indexOf(active.id as T);
    const newIndex = orderedIds.indexOf(over.id as T);
    if (oldIndex < 0 || newIndex < 0) {
      return;
    }

    reorderConnectionTypes(arrayMove(orderedIds, oldIndex, newIndex));
  };

  return (
    <div className={cn(
      "shrink-0 border-border/60",
      compact
        ? "max-h-[35dvh] overflow-y-auto border-b bg-muted/35 p-2 dark:bg-background/30 min-[560px]:max-h-none min-[560px]:w-41 min-[560px]:border-r min-[560px]:border-b-0"
        : "w-44 border-r bg-muted/20 px-2 py-2",
    )}>
      <div className={cn(
        "px-2 py-1.5 text-muted-foreground",
        compact ? "text-xs font-medium" : "text-[11px] font-semibold uppercase tracking-wider",
      )}>
        {t("连接类型")}
      </div>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={orderedIds} strategy={compact ? rectSortingStrategy : verticalListSortingStrategy}>
          <div className={compact ? "grid grid-cols-2 gap-1 min-[430px]:grid-cols-3 min-[560px]:grid-cols-1" : "space-y-1"}>
            {orderedOptions.map((option) => (
              <SortableConnectionTypeButton
                key={option.type}
                option={option}
                selected={selectedType === option.type}
                onSelect={onSelect}
                compact={compact}
              />
            ))}
          </div>
        </SortableContext>
      </DndContext>
    </div>
  );
}
