import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";

type HandleEvent = PointerEvent<HTMLDivElement>;
type ResizeMove = (event: HandleEvent) => void;

export function useResizeDrag(
  cursor: "ew-resize" | "col-resize" | "row-resize",
  begin: (event: HandleEvent) => ResizeMove | undefined,
) {
  const [isDragging, setIsDragging] = useState(false);
  const drag = useRef<{ id: number; move: ResizeMove; cleanup: () => void } | null>(null);

  const finish = useCallback(() => {
    const active = drag.current;
    if (!active) return;
    drag.current = null;
    active.cleanup();
    setIsDragging(false);
  }, []);

  useEffect(() => () => {
    const active = drag.current;
    drag.current = null;
    active?.cleanup();
  }, []);

  const onPointerDown = (event: HandleEvent) => {
    if (!event.isPrimary || event.button !== 0 || drag.current) return;
    const move = begin(event);
    if (!move) return;

    event.preventDefault();
    const { currentTarget: handle, pointerId } = event;
    handle.setPointerCapture(pointerId);
    const { style } = document.body;
    const previous = { cursor: style.cursor, userSelect: style.userSelect };
    style.cursor = cursor;
    style.userSelect = "none";
    window.addEventListener("blur", finish);
    drag.current = {
      id: pointerId,
      move,
      cleanup() {
        window.removeEventListener("blur", finish);
        Object.assign(style, previous);
        if (handle.hasPointerCapture(pointerId)) handle.releasePointerCapture(pointerId);
      },
    };
    setIsDragging(true);
  };

  const onPointerMove = (event: HandleEvent) => {
    const active = drag.current;
    if (active?.id !== event.pointerId) return;
    if (event.pointerType === "mouse" && (event.buttons & 1) === 0) {
      finish();
      return;
    }
    active.move(event);
  };

  const end = (event: HandleEvent) => {
    if (drag.current?.id === event.pointerId) finish();
  };

  return {
    isDragging,
    bindings: { onPointerDown, onPointerMove, onPointerUp: end, onPointerCancel: end, onLostPointerCapture: end },
  };
}
