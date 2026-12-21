import { useCallback, useEffect, useState, type ComponentPropsWithoutRef, type RefObject } from "react";
import { cn } from "@/lib/utils";

/** 保留原生滚动视口及其引用，提示层在视口之外，不参与滚动。 */
export function HintedViewport({ viewportRef, containerClassName, className, ...props }: ComponentPropsWithoutRef<"div"> & {
  viewportRef?: RefObject<HTMLDivElement | null>;
  containerClassName?: string;
}) {
  const [viewport, setViewport] = useState<HTMLDivElement | null>(null);
  const attach = useCallback((node: HTMLDivElement | null) => {
    if (viewportRef) viewportRef.current = node;
    setViewport(node);
  }, [viewportRef]);
  return (
    <div className={cn("relative flex min-h-0 min-w-0 flex-col", containerClassName)}>
      <div {...props} ref={attach} className={cn("min-h-0 overflow-auto", className)} />
      <ScrollEdgeHints viewport={viewport} />
    </div>
  );
}

/** 位于滚动视口外，不拦截操作，也不改变可滚动区域的尺寸。 */
export function ScrollEdgeHints({ viewport }: { viewport: HTMLElement | null }) {
  const [edges, setEdges] = useState({ top: false, bottom: false });

  useEffect(() => {
    if (!viewport) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const top = viewport.scrollTop > 1;
      const bottom = viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop > 1;
      setEdges((previous) => previous.top === top && previous.bottom === bottom
        ? previous : { top, bottom });
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const resizeObserver = new ResizeObserver(schedule);
    const observeContent = () => {
      resizeObserver.disconnect();
      resizeObserver.observe(viewport);
      for (const child of viewport.children) resizeObserver.observe(child);
      schedule();
    };
    const mutationObserver = new MutationObserver(observeContent);
    mutationObserver.observe(viewport, { childList: true, subtree: true, characterData: true });
    viewport.addEventListener("scroll", schedule, { passive: true });
    observeContent();
    return () => {
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      mutationObserver.disconnect();
      viewport.removeEventListener("scroll", schedule);
    };
  }, [viewport]);

  return (
    <div className="scroll-edge-hints" aria-hidden="true">
      <span className="scroll-edge-hint scroll-edge-hint-top" data-visible={edges.top} />
      <span className="scroll-edge-hint scroll-edge-hint-bottom" data-visible={edges.bottom} />
    </div>
  );
}
