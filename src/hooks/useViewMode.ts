import { useEffect, useCallback } from "react";
import { useSettingsStore, type ViewMode } from "@/store/settings";
import { useTabsStore } from "@/store/tabs";
import { IS_MOBILE } from "@/lib/platform";

const openKeyboardLayer =
  '[data-state="open"]:is([role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"])';

function viewShortcut(event: KeyboardEvent, isMac: boolean) {
  if (event.altKey) return;
  if (event.key === "F11" && !event.shiftKey && !event.ctrlKey && !event.metaKey) {
    return "immersive";
  }
  const command = isMac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey;
  if (command && event.shiftKey && event.key.toLowerCase() === "f") {
    return "focus";
  }
}

/**
 * 视图模式快捷键 & 状态管理 hook
 *
 * - F11: 切换沉浸模式（normal ↔ immersive，或 focus → immersive）
 * - Ctrl/Command+Shift+F: 切换专注模式（normal ↔ focus，或 immersive → focus）
 * - 所有会话关闭时自动回到 normal
 */
export function useViewMode(enableShortcuts = false) {
  const { viewMode, setSettings } = useSettingsStore();
  const sessionCount = useTabsStore((s) => s.sessions.length);

  // 所有会话关闭 → 回到 normal
  useEffect(() => {
    if (viewMode !== "normal" && sessionCount === 0) {
      setSettings({ viewMode: "normal" });
    }
  }, [viewMode, sessionCount, setSettings]);

  const setViewMode = useCallback((mode: ViewMode) => {
    setSettings({ viewMode: mode });
  }, [setSettings]);

  const toggleImmersiveMode = useCallback(() => {
    const current = useSettingsStore.getState().viewMode;
    setSettings({ viewMode: current === "immersive" ? "normal" : "immersive" });
  }, [setSettings]);

  const toggleFocusMode = useCallback(() => {
    const current = useSettingsStore.getState().viewMode;
    setSettings({ viewMode: current === "focus" ? "normal" : "focus" });
  }, [setSettings]);

  // 只有 App 监听窗口按键，避免多个实例争用系统快捷键。
  useEffect(() => {
    if (IS_MOBILE || !enableShortcuts) return;

    const isMac = /Mac/i.test(navigator.platform);
    const consumed = new Set<string>();
    const clearKeys = () => consumed.clear();

    const consume = (event: KeyboardEvent) => {
      event.preventDefault();
      event.stopPropagation();
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing) return;
      // 连发沿用首次按下时的归属，即使此时修饰键已经松开。
      if (event.repeat) {
        if (consumed.has(event.code)) consume(event);
        return;
      }

      const mode = viewShortcut(event, isMac);
      if (!mode || !document.hasFocus() || document.querySelector(openKeyboardLayer)) return;

      consume(event);
      consumed.add(event.code);
      if (mode === "immersive") toggleImmersiveMode();
      else toggleFocusMode();
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      if (consumed.delete(event.code)) consume(event);
    };

    // 在 xterm 和图形会话收到按键前处理视图快捷键。
    window.addEventListener("keydown", handleKeyDown, true);
    window.addEventListener("keyup", handleKeyUp, true);
    window.addEventListener("blur", clearKeys);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
      window.removeEventListener("keyup", handleKeyUp, true);
      window.removeEventListener("blur", clearKeys);
    };
  }, [enableShortcuts, toggleImmersiveMode, toggleFocusMode]);

  return {
    viewMode,
    setViewMode,
    toggleImmersiveMode,
    toggleFocusMode,
    isImmersive: viewMode === "immersive",
    isFocus: viewMode === "focus",
    isNormal: viewMode === "normal",
  };
}
