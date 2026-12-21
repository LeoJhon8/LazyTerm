import {
  DndContext,
  DragOverlay,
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
import { GripVertical } from "lucide-react";
import { useState } from "react";
import { createPortal } from "react-dom";
import { CSS } from "@dnd-kit/utilities";
import { useI18n } from "@/i18n";
import { cn } from "@/lib/utils";
import { useConnectionTypeOrderStore, type ConnectionTypeId } from "@/store/connection-type-order";
import type { ConnectionTypeOption } from "./connection-type-options";

const sortTransition = { duration: 150, easing: "ease-out" };

function typeRowClass(compact: boolean) {
  return cn(
    "relative flex w-full min-w-0 select-none items-center rounded-md pl-3 pr-6 text-ui [&>svg]:shrink-0 [&>svg]:stroke-[1.7]",
    compact ? "min-h-10 gap-2 py-2 pointer-coarse:min-h-11" : "gap-3 py-2.5",
  );
}

function TypeContent({ option, compact, preview = false }: {
  option: ConnectionTypeOption<ConnectionTypeId>;
  compact: boolean;
  preview?: boolean;
}) {
  const { t } = useI18n();
  return (
    <>
      {option.icon}
      <span className={cn("selection-label", compact ? "min-w-0 text-left leading-4" : "truncate")}>
        {t(option.labelKey)}
      </span>
      <GripVertical
        aria-hidden="true"
        className={cn(
          "absolute right-1.5 size-3.5 text-muted-foreground",
          !preview && "opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 pointer-coarse:opacity-100",
        )}
      />
    </>
  );
}

function SortableConnectionTypeButton<T extends ConnectionTypeId>({
  option,
  selected,
  onSelect,
  compact,
  grid,
  reducedMotion,
}: {
  option: ConnectionTypeOption<T>;
  selected: boolean;
  onSelect: (type: T) => void;
  compact: boolean;
  grid: boolean;
  reducedMotion: boolean;
}) {
  const {
    activeIndex,
    overIndex,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: option.type, transition: reducedMotion ? null : sortTransition });

  // 使用独立预览时，排序算法将源项移到预计落位，提示跟随占位项移动。
  const moving = isDragging && overIndex >= 0 && activeIndex !== overIndex;
  return (
    <div
      ref={setNodeRef}
      className={cn(
        "relative min-w-0 rounded-md",
        isDragging && "bg-primary/5",
        moving && grid && "ring-2 ring-inset ring-primary/70",
        moving && !grid && "after:absolute after:inset-x-1 after:h-0.5 after:rounded-full after:bg-primary",
        moving && !grid && (overIndex < activeIndex ? "after:-top-0.5" : "after:-bottom-0.5"),
      )}
      style={{ transform: CSS.Translate.toString(transform), transition }}
    >
      <button
        type="button"
        aria-pressed={selected}
        onClick={() => onSelect(option.type)}
        {...listeners}
        className={cn(
          typeRowClass(compact),
          "group h-full cursor-grab transition-colors focus-visible:outline-focus focus-visible:outline-ring active:cursor-grabbing",
          isDragging ? "opacity-drag-source" : "selectable-row",
          !selected && "font-medium text-muted-foreground hover:bg-list-hover hover:text-foreground",
        )}
      >
        <TypeContent option={option} compact={compact} />
      </button>
    </div>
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
  const reorderConnectionTypes = useConnectionTypeOrderStore((state) => state.reorderConnectionTypes);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 5 } }),
  );
  const [dragId, setDragId] = useState<T | null>(null);
  const preview = options.find((option) => option.type === dragId);
  const grid = compact && !window.matchMedia("(min-width: 560px)").matches;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const orderedIds = options.map((option) => option.type);

  const handleDragEnd = (event: DragEndEvent) => {
    setDragId(null);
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
      "shrink-0 overflow-y-auto border-(--desktop-divider) bg-(--dialog-section)",
      compact
        ? "max-h-[35dvh] border-b p-2 min-[560px]:max-h-none min-[560px]:w-(--connection-sidebar-width) min-[560px]:border-r min-[560px]:border-b-0"
        : "w-44 border-r p-2",
    )}>
      <div className="px-3 py-2 text-ui font-semibold leading-5">
        {t("连接类型")}
      </div>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={({ active }) => setDragId(active.id as T)}
        onDragCancel={() => setDragId(null)}
        onDragEnd={handleDragEnd}
      >
        <SortableContext items={orderedIds} strategy={grid ? rectSortingStrategy : verticalListSortingStrategy}>
          <div className={compact ? "grid grid-cols-2 gap-1 min-[430px]:grid-cols-3 min-[560px]:grid-cols-1" : "space-y-1"}>
            {options.map((option) => (
              <SortableConnectionTypeButton
                key={option.type}
                option={option}
                selected={selectedType === option.type}
                onSelect={onSelect}
                compact={compact}
                grid={grid}
                reducedMotion={reducedMotion}
              />
            ))}
          </div>
        </SortableContext>
        {createPortal(
          <DragOverlay
            zIndex={9999}
            adjustScale={false}
            style={{ pointerEvents: "none" }}
            dropAnimation={reducedMotion ? null : sortTransition}
          >
            {preview && (
              <div
                aria-hidden="true"
                className={cn(
                  typeRowClass(compact),
                  "h-full bg-background font-medium text-foreground shadow-(--floating-shadow) ring-1 ring-inset ring-primary/40",
                )}
              >
                <TypeContent option={preview} compact={compact} preview />
              </div>
            )}
          </DragOverlay>,
          document.body,
        )}
      </DndContext>
    </div>
  );
}
