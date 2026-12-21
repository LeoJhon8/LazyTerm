import { useResizeDrag } from "@/hooks/useResizeDrag";
import { useSettingsStore } from "@/store/settings";
import { cn } from "@/lib/utils";

interface ResizeHandleProps {
  side: "left" | "right";
}

const MIN_WIDTH = 220;
const MAX_WIDTH = 400;

export function ResizeHandle({ side }: ResizeHandleProps) {
  const setSettings = useSettingsStore((state) => state.setSettings);
  const { isDragging, bindings } = useResizeDrag("ew-resize", () => (event) => {
    const rawWidth = side === "left" ? event.clientX : window.innerWidth - event.clientX;
    const width = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, rawWidth));
    setSettings(side === "left" ? { leftPanelWidth: width } : { rightPanelWidth: width });
  });

  return (
    <div
      data-dragging={isDragging}
      {...bindings}
      className={cn(
        "resize-handle group absolute inset-y-0 z-50 w-3 touch-none cursor-ew-resize select-none",
        side === "left" ? "right-0 translate-x-1/2" : "left-0 -translate-x-1/2",
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          "resize-grip pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full transition-all duration-150",
          isDragging
            ? "h-20 w-0.5 opacity-100"
            : "h-10 w-px bg-border/80 opacity-55 group-hover:h-16 group-hover:w-0.5 group-hover:opacity-100",
        )}
      />
    </div>
  );
}
