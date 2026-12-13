import { useEffect, useState, useMemo, useCallback } from "react";
import { useHistoryStore } from "@/store/history";
import { useQuickCommandsStore } from "@/store/quick-commands";
import { useSettingsStore } from "@/store/settings";
import { cn } from "@/lib/utils";
import { Terminal, Zap } from "lucide-react";
import { useI18n } from "@/i18n";

export interface AutocompletePos {
  active: boolean;
  buffer: string;
  x: number;
  y: number;
  parentWidth?: number;
  parentHeight?: number;
  cellHeight?: number;
}

export function TerminalAutocompleteUI({
  sessionId,
  onAccept,
}: {
  sessionId: string;
  onAccept: (text: string) => void;
}) {
  const { t } = useI18n();
  const [pos, setPos] = useState<AutocompletePos>({ active: false, buffer: "", x: 0, y: 0 });
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const historyCommands = useHistoryStore((state) => state.commands);
  const quickCommands = useQuickCommandsStore((state) => state.commands);
  const autocompleteSource = useSettingsStore((state) => state.autocompleteSource);

  useEffect(() => {
    const handler = (e: CustomEvent) => setPos(e.detail);
    window.addEventListener(`autocomplete-suggest-${sessionId}`, handler as EventListener);
    return () => window.removeEventListener(`autocomplete-suggest-${sessionId}`, handler as EventListener);
  }, [sessionId]);

  const suggestions = useMemo(() => {
    if (!pos.active) return [];

    const query = pos.buffer.trim();
    if (!query) return [];

    const normalizedQuery = query.toLowerCase();
    const isSameAsCurrentLine = (command: string) => command.trim() === query;
    const score = (label: string, command: string) => {
      const normalizedLabel = label.toLowerCase();
      const normalizedCommand = command.toLowerCase();

      if (normalizedCommand.startsWith(normalizedQuery)) return 0;
      if (normalizedLabel.startsWith(normalizedQuery)) return 1;
      if (normalizedCommand.includes(normalizedQuery)) return 2;
      if (normalizedLabel.includes(normalizedQuery)) return 3;
      return Number.POSITIVE_INFINITY;
    };

    const showQuick = autocompleteSource.includes("quick");
    const showHistory = autocompleteSource.includes("history");

    const quickMatches = showQuick
      ? quickCommands
          .map((command) => ({ command, rank: score(command.label, command.command) }))
          .filter(({ command, rank }) => rank < Number.POSITIVE_INFINITY && !isSameAsCurrentLine(command.command))
          .sort((a, b) => a.rank - b.rank || a.command.order - b.command.order)
          .map(({ command }) => ({
            id: `q_${command.id}`,
            label: command.label,
            command: command.command,
            type: "quick" as const,
          }))
      : [];

    const quickCommandSet = new Set(quickMatches.map((item) => item.command));
    const historyMatches = showHistory
      ? historyCommands
          .map((command) => ({ command, rank: score(command.command, command.command) }))
          .filter(
            ({ command, rank }) =>
              rank < Number.POSITIVE_INFINITY &&
              !isSameAsCurrentLine(command.command) &&
              !quickCommandSet.has(command.command)
          )
          .sort((a, b) => a.rank - b.rank || b.command.timestamp - a.command.timestamp)
          .slice(0, 10)
          .map(({ command }) => ({
            id: `h_${command.id}`,
            label: command.command,
            command: command.command,
            type: "history" as const,
          }))
      : [];

    return [...quickMatches, ...historyMatches].slice(0, 8);
  }, [pos.active, pos.buffer, quickCommands, historyCommands, autocompleteSource]);

  useEffect(() => {
    setSelectedIndex(-1);
  }, [suggestions]);

  const handleAccept = useCallback((command: string) => {
    onAccept(command);
    setSelectedIndex(-1);
  }, [onAccept]);

  useEffect(() => {
    if (!pos.active || suggestions.length === 0) return;

    const handleKey = (e: CustomEvent) => {
      const { key } = e.detail;

      if (key === "ArrowDown") {
        setSelectedIndex((prev) => (prev < 0 ? 0 : (prev + 1) % suggestions.length));
      } else if (key === "ArrowUp") {
        setSelectedIndex((prev) => (
          prev < 0 ? suggestions.length - 1 : (prev - 1 + suggestions.length) % suggestions.length
        ));
      } else if (key === "Enter") {
        if (selectedIndex < 0) {
          return;
        }

        const selected = suggestions[selectedIndex];
        if (selected) {
          handleAccept(selected.command);
        }
      }
    };

    window.addEventListener(`lazy-term-autocomplete-key-${sessionId}`, handleKey as EventListener);
    return () => window.removeEventListener(`lazy-term-autocomplete-key-${sessionId}`, handleKey as EventListener);
  }, [sessionId, pos.active, suggestions, selectedIndex, handleAccept]);

  useEffect(() => {
    const hasSuggestions = pos.active && suggestions.length > 0;
    const hasSelectedSuggestion = hasSuggestions && selectedIndex >= 0 && selectedIndex < suggestions.length;
    const canNavigateUp = hasSuggestions && selectedIndex > 0;
    const canNavigateDown = hasSuggestions && selectedIndex < suggestions.length - 1;
    window.dispatchEvent(new CustomEvent(`autocomplete-status-${sessionId}`, {
      detail: { hasSuggestions, hasSelectedSuggestion, canNavigateUp, canNavigateDown },
    }));
  }, [sessionId, pos.active, suggestions.length, selectedIndex]);

  if (!pos.active || suggestions.length === 0) return null;

  const containerWidth = pos.parentWidth || (typeof window !== "undefined" ? window.innerWidth : 1000);
  const viewportHeight = typeof window !== "undefined" ? window.innerHeight : 1000;
  const edgePadding = 8;
  const popupWidth = Math.min(300, Math.max(200, containerWidth - edgePadding * 2));

  const maxLeft = Math.max(edgePadding, containerWidth - popupWidth - edgePadding);
  const leftPos = Math.min(Math.max(pos.x, edgePadding), maxLeft);

  const popupMaxHeight = Math.min(suggestions.length * 36 + 40, 350);
  const containerHeight = pos.parentHeight || viewportHeight;
  const isOverflowingBottom = pos.y + popupMaxHeight > containerHeight - 20;

  return (
    <div
      className="absolute z-100 flex flex-col overflow-hidden rounded-lg border border-border/70 floating-surface"
      style={{
        left: leftPos,
        top: isOverflowingBottom ? "auto" : pos.y + 4,
        bottom: isOverflowingBottom ? containerHeight - pos.y + (pos.cellHeight || 20) + 4 : "auto",
        minWidth: "200px",
        width: popupWidth,
        maxWidth: "calc(100% - 16px)",
        maxHeight: "350px",
      }}
    >
      <div className="px-3 py-1.5 text-xs font-medium text-muted-foreground bg-muted/20 border-b border-border/60 flex items-center justify-between">
        <span>{t("智能提示")}</span>
        <span className="rounded border border-border/60 px-1 text-[10px] font-mono text-muted-foreground">Enter</span>
      </div>
      <div className="flex flex-col py-1">
        {suggestions.map((item, index) => {
          const isSelected = index === selectedIndex;
          const isHistory = item.type === "history";

          return (
            <div
              key={item.id}
              onClick={() => handleAccept(item.command)}
              onPointerMove={() => setSelectedIndex(index)}
              className={cn(
                "flex items-center gap-3 px-3 py-2 text-[13px] cursor-pointer border-l-2 border-transparent transition-colors duration-150",
                isSelected ? "border-l-primary bg-primary/10 text-foreground" : "text-muted-foreground hover:bg-accent/40 hover:text-foreground"
              )}
            >
              <div className={cn(
                "flex h-5 w-5 shrink-0 items-center justify-center rounded-md transition-colors",
                isSelected ? "bg-primary/20 text-primary" : "bg-muted/60 text-muted-foreground"
              )}>
                {isHistory ? <Terminal className="h-3 w-3" /> : <Zap className="h-3 w-3" />}
              </div>
              <div className="flex flex-col min-w-0 flex-1">
                <span className="truncate font-medium">{item.label}</span>
                {item.type === "quick" && item.command !== item.label && (
                  <span className="truncate text-[11px] text-muted-foreground font-mono mt-0.5 leading-4">{item.command}</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
