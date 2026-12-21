import { useDndContext } from "@dnd-kit/core";
import { useLayoutEffect } from "react";
import { IS_DESKTOP } from "@/lib/platform";

/** 只跟随已激活的鼠标拖动，不干预传感器、指针捕获或落位。 */
export function MouseDragCursor() {
  const { active, activatorEvent } = useDndContext();
  const draggingWithMouse = IS_DESKTOP && active !== null
    && activatorEvent instanceof MouseEvent
    && (!("pointerType" in activatorEvent) || activatorEvent.pointerType === "mouse");

  useLayoutEffect(() => {
    if (!draggingWithMouse) return;

    const root = document.documentElement;
    const restore = () => root.classList.remove("mouse-dragging");
    root.classList.add("mouse-dragging");
    window.addEventListener("blur", restore);
    return () => {
      window.removeEventListener("blur", restore);
      restore();
    };
  }, [draggingWithMouse]);

  return null;
}
