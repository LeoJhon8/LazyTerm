import { useState, type ComponentPropsWithRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { closestCenter, DndContext, DragOverlay, type DndContextProps, type Modifier } from "@dnd-kit/core";
import { horizontalListSortingStrategy, rectSortingStrategy, SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS, isKeyboardEvent } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";
import { MouseDragCursor } from "@/components/ui/MouseDragCursor";
import { getSortTransition } from "@/lib/sort-feedback";
import { cn } from "@/lib/utils";

const strategies = {
  vertical: verticalListSortingStrategy,
  horizontal: horizontalListSortingStrategy,
  grid: rectSortingStrategy,
  wrap: rectSortingStrategy,
};
type Layout = keyof typeof strategies;

export type SortableRowState = Pick<ReturnType<typeof useSortable>,
  "attributes" | "listeners" | "setActivatorNodeRef" | "isDragging" | "isSorting"
>;

export function SortGrip({ sorting, className }: { sorting: boolean; className?: string }) {
  if (sorting) return null;
  return (
    <GripVertical
      aria-hidden="true"
      strokeWidth={1.7}
      className={cn(
        "pointer-events-none absolute right-1.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground opacity-0 group-hover:opacity-45 group-focus-visible:opacity-100 group-has-[:focus-visible]:opacity-100 pointer-coarse:opacity-100",
        className,
      )}
    />
  );
}

// 树和标签按指针命中静止的目标。等原尺寸测量完成后只偏移预览，避免遮住落点。
const offsetFromTarget: Modifier = ({ activatorEvent, overlayNodeRect, transform, windowRect }) => {
  if (!overlayNodeRect || !windowRect || !(activatorEvent instanceof PointerEvent)) return transform;
  const distance = overlayNodeRect.height + 4;
  const fitsBelow = overlayNodeRect.bottom + transform.y + distance <= windowRect.bottom;
  return { ...transform, y: transform.y + (fitsBelow ? distance : -distance) };
};

function previewTransition(event: Event | null) {
  const transition = getSortTransition();
  return transition && isKeyboardEvent(event)
    ? CSS.Transition.toString({ ...transition, property: "transform" })
    : undefined;
}

export function SortPreview({ children, offsetPointer = false }: { children: ReactNode; offsetPointer?: boolean }) {
  return (
    <>
      <MouseDragCursor />
      {createPortal(
        <DragOverlay
          zIndex={9999}
          adjustScale={false}
          style={{ pointerEvents: "none" }}
          modifiers={offsetPointer ? [offsetFromTarget] : undefined}
          transition={previewTransition}
          dropAnimation={getSortTransition()}
        >
          {children && (
            <div inert aria-hidden="true" className="h-full select-none rounded-md bg-background text-foreground shadow-(--floating-shadow) ring-1 ring-inset ring-primary/40">
              {children}
            </div>
          )}
        </DragOverlay>,
        document.body,
      )}
    </>
  );
}

function SortableRow({ id, layout, animation, className, children }: {
  id: string;
  layout: Layout;
  animation: ReturnType<typeof getSortTransition>;
  className?: string;
  children: (state: SortableRowState) => ReactNode;
}) {
  const sort = useSortable({ id, transition: animation });
  const { activeIndex, overIndex, setNodeRef, transform, transition, isDragging } = sort;
  // 使用独立预览时，占位项随排序算法移动，插入线跟随预计落位。
  const moving = isDragging && overIndex >= 0 && activeIndex !== overIndex;
  const before = overIndex < activeIndex;
  const drop = layout === "grid" || layout === "wrap" ? "inside" : layout === "horizontal"
    ? (before ? "left" : "right")
    : (before ? "top" : "bottom");
  return (
    <div
      ref={setNodeRef}
      data-sort-drop={moving ? drop : undefined}
      className={cn("relative min-w-0 rounded-md", isDragging && "bg-primary/5", className)}
      style={{
        // 换行的按键宽度不同，让位项和占位轮廓跟随目标尺寸，浮动预览仍保持原尺寸。
        transform: layout === "wrap" ? CSS.Transform.toString(transform) : CSS.Translate.toString(transform),
        transition,
      }}
    >
      {children(sort)}
    </div>
  );
}

export function SortableList<T>({
  items, getId, sensors, onDragEnd, layout = "vertical", className, containerProps, itemClassName, empty, renderRow, renderPreview,
}: Pick<DndContextProps, "sensors" | "onDragEnd"> & {
  items: T[];
  getId: (item: T) => string;
  layout?: Layout;
  className?: string;
  containerProps?: Pick<ComponentPropsWithRef<"div">, "ref" | "onWheel">;
  itemClassName?: string;
  empty?: ReactNode;
  renderRow: (item: T, sort: SortableRowState) => ReactNode;
  renderPreview: (item: T) => ReactNode;
}) {
  const [dragId, setDragId] = useState<string | null>(null);
  const preview = dragId === null ? undefined : items.find((item) => getId(item) === dragId);
  const animation = getSortTransition();

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={({ active }) => setDragId(String(active.id))}
      onDragCancel={() => setDragId(null)}
      onDragEnd={(event) => {
        setDragId(null);
        onDragEnd?.(event);
      }}
    >
      <SortableContext items={items.map(getId)} strategy={strategies[layout]}>
        <div className={className} {...containerProps}>
          {items.length === 0 ? empty : items.map((item) => (
            <SortableRow key={getId(item)} id={getId(item)} layout={layout} animation={animation} className={itemClassName}>
              {(sort) => renderRow(item, sort)}
            </SortableRow>
          ))}
        </div>
      </SortableContext>
      <SortPreview>{preview && renderPreview(preview)}</SortPreview>
    </DndContext>
  );
}
