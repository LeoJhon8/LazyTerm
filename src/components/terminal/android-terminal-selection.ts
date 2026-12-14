import type { IMarker } from "@xterm/xterm";
import type { TerminalInstance } from "./terminal-runtime";

type Point = { x: number; y: number };
type CellRange = { row: number; start: number; end: number };
type Anchor = CellRange & { marker: IMarker; adjusted: boolean };
type Handle = "start" | "end";

export interface TouchSelectionLayout {
  start: Point | null;
  end: Point | null;
  toolbarBelow: boolean;
  adjusting: boolean;
  canCopy: boolean;
}

// xterm renders a grid, not selectable DOM text. Keep positions in buffer cells
// with an exclusive end so wrapped rows and wide characters use xterm's copy logic.
export function createTouchSelection(
  instance: TerminalInstance,
  render: (layout: TouchSelectionLayout | null) => void,
) {
  const { terminal } = instance;
  const screen = terminal.element!.querySelector<HTMLElement>(".xterm-screen")!;
  const pane = screen.closest<HTMLElement>('[data-view-type="terminal"]')!;
  let active = false;
  let anchor: Anchor | null = null;
  let offset = { x: 0, y: 0 };

  function cellRange(column: number, index: number, word = false): CellRange | null {
    const { cols, buffer } = terminal;
    const line = buffer.active.getLine(index);
    if (!line) return null;
    let start = Math.max(0, Math.min(cols - 1, column));
    if (start > 0 && line.getCell(start)?.getWidth() === 0) start--;
    let end = start + Math.max(1, line.getCell(start)?.getWidth() ?? 1);
    const isText = (col: number) => {
      const cell = line.getCell(col);
      return cell?.getWidth() === 0 || !!cell?.getChars().trim();
    };
    if (word && isText(start)) {
      while (start > 0 && isText(start - 1)) start--;
      while (end < cols && isText(end)) end++;
    }
    return { row: index, start, end };
  }

  function cellAt(x: number, y: number, word = false) {
    const rect = screen.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const { cols, rows, buffer } = terminal;
    const column = Math.floor((x - rect.left) * cols / rect.width);
    const row = Math.floor((y - rect.top) * rows / rect.height);
    return cellRange(column, buffer.active.viewportY + Math.max(0, Math.min(rows - 1, row)), word);
  }

  function startGesture(fixed: CellRange) {
    // xterm moves markers with their lines when old scrollback is discarded.
    const buffer = terminal.buffer.active;
    const marker = terminal.registerMarker(fixed.row - buffer.baseY - buffer.cursorY);
    anchor = { ...fixed, marker, adjusted: false };
    instance.onTouchSelection?.("start");
  }

  function release(copy: boolean) {
    if (!anchor) return;
    const { marker } = anchor;
    anchor = null;
    marker.dispose();
    instance.onTouchSelection?.(copy ? "copy" : "release");
  }

  function reset() {
    release(false);
    active = false;
    render(null);
  }

  function dismiss() {
    if (!active) return false;
    reset();
    terminal.clearSelection();
    return true;
  }

  function refresh() {
    if (!active) return;
    if (anchor?.marker.isDisposed) {
      dismiss();
      return;
    }
    const range = terminal.getSelectionPosition();
    if (!range) return reset();
    const rect = screen.getBoundingClientRect();
    const parent = pane.getBoundingClientRect();
    const { viewportY } = terminal.buffer.active;
    const position = (point: Point, end: boolean) => {
      const row = point.y - viewportY;
      if (row < 0 || row >= terminal.rows) return null;
      return {
        x: rect.left - parent.left + point.x * rect.width / terminal.cols,
        y: rect.top - parent.top + (row + Number(end)) * rect.height / terminal.rows,
      };
    };
    render({
      start: position(range.start, false),
      end: position(range.end, true),
      toolbarBelow: range.start.y + range.end.y < 2 * viewportY + terminal.rows,
      adjusting: !!anchor,
      canCopy: range.start.y !== range.end.y || !!terminal.getSelection(),
    });
  }

  function begin(x: number, y: number) {
    if (anchor) return false;
    const word = cellAt(x, y, true);
    if (!word) return false;
    offset = { x: 0, y: 0 };
    active = true;
    startGesture(word);
    terminal.select(word.start, word.row, word.end - word.start);
    return true;
  }

  function beginHandle(handle: Handle, x: number, y: number) {
    const range = terminal.getSelectionPosition();
    if (!active || !range || anchor) return false;
    const rect = screen.getBoundingClientRect();
    const { cols, rows, buffer } = terminal;
    // Start dragging from the cell center even when the finger hits the edge of a handle.
    const moving = range[handle];
    const fixed = handle === "start"
      ? cellRange(range.end.x - 1, range.end.y)
      : cellRange(range.start.x, range.start.y);
    if (!fixed) return false;
    offset = {
      x: rect.left + (moving.x + (handle === "end" ? -0.5 : 0.5)) * rect.width / cols - x,
      y: rect.top + (moving.y - buffer.active.viewportY + 0.5) * rect.height / rows - y,
    };
    startGesture(fixed);
    refresh();
    return true;
  }

  function move(x: number, y: number) {
    if (!anchor) return;
    if (anchor.marker.isDisposed) {
      dismiss();
      return;
    }
    const cell = cellAt(x + offset.x, y + offset.y);
    if (!cell) return;
    const { cols } = terminal;
    const fixedRow = anchor.marker.line * cols;
    const start = Math.min(fixedRow + anchor.start, cell.row * cols + cell.start);
    const end = Math.max(fixedRow + anchor.end, cell.row * cols + cell.end);
    const current = terminal.getSelectionPosition();
    if (current && current.start.y * cols + current.start.x === start
      && current.end.y * cols + current.end.x === end) return;
    anchor.adjusted = true;
    terminal.select(start % cols, Math.floor(start / cols), end - start);
  }

  function end() {
    if (!anchor) return;
    if (anchor.marker.isDisposed) {
      dismiss();
      return;
    }
    // Long press also opens Paste. Only a real range change opts into copy-on-select.
    release(anchor.adjusted);
    refresh();
  }

  return { begin, beginHandle, move, end, dismiss, refresh };
}
