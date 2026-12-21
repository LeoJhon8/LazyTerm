import { useResizeDrag } from "@/hooks/useResizeDrag";
import { usePanesStore, type PaneNode, type PaneSplit } from "@/store/panes";
import { PaneView } from "./PaneView";
import { WelcomePage } from "./WelcomePage";
import { cn } from "@/lib/utils";
import { isLeaf } from "@/lib/pane-utils";
import { IS_DESKTOP } from "@/lib/platform";

import { useTabsStore } from "@/store/tabs";

/**
 * 面板容器组件
 * 递归渲染面板树
 */
export function PaneContainer() {
  const activeTabId = useTabsStore(state => state.activeTabId);
  const tabs = useTabsStore(state => state.tabs);
  const workspaces = usePanesStore(state => state.workspaces);
  const activeRootNode = activeTabId ? workspaces[activeTabId]?.rootNode : null;

  return (
    <div className="relative h-full w-full">
      {!activeRootNode && <WelcomePage />}
      {tabs.map((tab) => {
        const rootNode = workspaces[tab.id]?.rootNode;
        if (!rootNode) {
          return null;
        }

        const isVisible = tab.id === activeTabId;
        return (
          <div
            key={tab.id}
            aria-hidden={!isVisible}
            data-workspace-id={tab.id}
            data-workspace-visible={isVisible ? "true" : "false"}
            className={cn(
              "absolute inset-0 h-full w-full",
              IS_DESKTOP && !isLeaf(rootNode) && "workspace-split",
              isVisible
                ? "visible z-10"
                : "invisible z-0 pointer-events-none",
            )}
          >
            <PaneNodeRenderer node={rootNode} isVisible={isVisible} />
          </div>
        );
      })}
    </div>
  );
}

/**
 * 递归渲染器 — 根据节点类型分发
 */
function PaneNodeRenderer({ node, isVisible, isSplit = false }: {
  node: PaneNode;
  isVisible: boolean;
  isSplit?: boolean;
}) {
  if (isLeaf(node)) {
    return <PaneView paneId={node.id} isVisible={isVisible} isSplit={isSplit} />;
  }
  return <PaneSplitView split={node} isVisible={isVisible} />;
}

/**
 * 分裂节点视图 — 两个子节点 + 调整手柄
 */
function PaneSplitView({ split, isVisible }: { split: PaneSplit; isVisible: boolean }) {
  const isHorizontal = split.direction === "horizontal";

  return (
    <div
      className={cn(
        "relative h-full w-full flex",
        isHorizontal ? "flex-row" : "flex-col"
      )}
    >
      {/* 第一个子节点 */}
      <div
        className="relative overflow-hidden"
        style={{
          flex: `0 0 calc((100% - var(--split-gap, 0px)) * ${split.ratio})`,
          minWidth: isHorizontal ? "80px" : undefined,
          minHeight: !isHorizontal ? "60px" : undefined,
        }}
      >
        <PaneNodeRenderer node={split.children[0]} isVisible={isVisible} isSplit />
      </div>

      {/* 调整手柄 */}
      <SplitResizeHandle splitId={split.id} direction={split.direction} />

      {/* 第二个子节点 */}
      <div
        className="relative overflow-hidden flex-1"
        style={{
          minWidth: isHorizontal ? "80px" : undefined,
          minHeight: !isHorizontal ? "60px" : undefined,
        }}
      >
        <PaneNodeRenderer node={split.children[1]} isVisible={isVisible} isSplit />
      </div>
    </div>
  );
}

/**
 * 分裂调整手柄
 */
interface SplitResizeHandleProps {
  splitId: string;
  direction: "horizontal" | "vertical";
}

function SplitResizeHandle({ splitId, direction }: SplitResizeHandleProps) {
  const setSplitRatio = usePanesStore((state) => state.setSplitRatio);
  const isHorizontal = direction === "horizontal";
  const cursor = isHorizontal ? "col-resize" : "row-resize";
  const { isDragging, bindings } = useResizeDrag(cursor, (event) => {
    const handle = event.currentTarget;
    const container = handle.parentElement;
    if (!container) return;

    const containerRect = container.getBoundingClientRect();
    // 分屏比例以两个面板的可用空间为准，保留按下时指针在手柄上的偏移。
    const handleRect = handle.getBoundingClientRect();
    const size = isHorizontal ? "width" : "height";
    const start = isHorizontal ? "left" : "top";
    const pointer = isHorizontal ? "clientX" : "clientY";
    const offset = IS_DESKTOP ? event[pointer] - handleRect[start] : 0;
    const containerSize = containerRect[size] - (IS_DESKTOP ? handleRect[size] : 0);
    if (containerSize <= 0) return;
    return (move) => {
      const relativePos = move[pointer] - containerRect[start] - offset;
      setSplitRatio(splitId, relativePos / containerSize);
    };
  });

  return (
    <div
      {...bindings}
      data-dragging={isDragging}
      data-direction={direction}
      className={cn(
        "resize-handle group relative touch-none z-10 flex shrink-0 items-center justify-center",
        "transition-colors duration-150 before:absolute before:content-['']",
        isHorizontal
          ? "cursor-col-resize before:inset-y-0 before:-left-1 before:-right-1"
          : "cursor-row-resize before:inset-x-0 before:-top-1 before:-bottom-1",
        IS_DESKTOP ? "split-resize-handle" : isHorizontal ? "w-[3px]" : "h-[3px]",
      )}
    >
      <div
        className={cn(
          "resize-grip transition-colors duration-150",
          !IS_DESKTOP && "bg-border/70",
          !IS_DESKTOP && (isHorizontal ? "h-full w-px" : "w-full h-px"),
        )}
      />
    </div>
  );
}
