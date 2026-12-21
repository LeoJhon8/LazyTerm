import { MouseSensor, TouchSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { arrayMove } from "@dnd-kit/sortable";
import { SortableList, SortGrip } from "@/components/ui/SortableList";
import { useI18n } from "@/i18n";
import { cn } from "@/lib/utils";
import { useConnectionTypeOrderStore, type ConnectionTypeId } from "@/store/connection-type-order";
import type { ConnectionTypeOption } from "./connection-type-options";

function typeRowClass(compact: boolean) {
  return cn(
    "relative flex w-full min-w-0 select-none items-center rounded-md pl-3 pr-6 text-ui [&>svg]:shrink-0 [&>svg]:stroke-[1.7]",
    compact ? "min-h-10 gap-2 py-2 pointer-coarse:min-h-11" : "gap-3 py-2.5",
  );
}

function TypeContent({ option, compact }: {
  option: ConnectionTypeOption<ConnectionTypeId>;
  compact: boolean;
}) {
  const { t } = useI18n();
  return (
    <>
      {option.icon}
      <span className={cn("selection-label", compact ? "min-w-0 text-left leading-4" : "truncate")}>
        {t(option.labelKey)}
      </span>
    </>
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
  const grid = compact && !window.matchMedia("(min-width: 560px)").matches;
  const orderedIds = options.map((option) => option.type);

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
      "shrink-0 overflow-y-auto border-(--desktop-divider) bg-(--dialog-section)",
      compact
        ? "max-h-[35dvh] border-b p-2 min-[560px]:max-h-none min-[560px]:w-(--connection-sidebar-width) min-[560px]:border-r min-[560px]:border-b-0"
        : "w-44 border-r p-2",
    )}>
      <div className="px-3 py-2 text-ui font-semibold leading-5">
        {t("连接类型")}
      </div>
      <SortableList
        items={options}
        getId={(option) => option.type}
        sensors={sensors}
        onDragEnd={handleDragEnd}
        layout={grid ? "grid" : "vertical"}
        className={compact ? "grid grid-cols-2 gap-1 min-[430px]:grid-cols-3 min-[560px]:grid-cols-1" : "space-y-1"}
        renderRow={(option, { listeners, isDragging, isSorting }) => (
          <button
            type="button"
            aria-pressed={selectedType === option.type}
            onClick={() => onSelect(option.type)}
            {...listeners}
            className={cn(
              typeRowClass(compact),
              "group h-full cursor-default transition-colors focus-visible:outline-focus focus-visible:outline-ring",
              isDragging ? "opacity-drag-source" : "selectable-row",
              selectedType !== option.type && "font-medium text-muted-foreground hover:bg-list-hover hover:text-foreground",
            )}
          >
            <TypeContent option={option} compact={compact} />
            <SortGrip sorting={isSorting} />
          </button>
        )}
        renderPreview={(option) => (
          <div className={cn(typeRowClass(compact), "h-full font-medium")}>
            <TypeContent option={option} compact={compact} />
          </div>
        )}
      />
    </div>
  );
}
