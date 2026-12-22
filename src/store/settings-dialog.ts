import { create } from "zustand";

/** 设置弹窗可打开的 Tab 页 */
export type SettingsTab = "interface" | "terminal" | "connection" | "proxies" | "layout" | "ai" | "credentials" | "data" | "about";

interface SettingsDialogData {
  /** 弹窗是否打开 */
  open: boolean;
  /** 打开时默认激活的 Tab */
  activeTab: SettingsTab;
  /** 显式指定的入口；Android 未指定时先显示设置目录。 */
  requestedTab: SettingsTab | null;
}

interface SettingsDialogActions {
  /** 打开设置弹窗，可指定默认 Tab */
  openSettings: (tab?: SettingsTab) => void;
  /** 关闭设置弹窗 */
  closeSettings: () => void;
  /** 设置当前激活 Tab */
  setActiveTab: (tab: SettingsTab) => void;
}

export type SettingsDialogState = SettingsDialogData & SettingsDialogActions;

export const useSettingsDialogStore = create<SettingsDialogState>()((set) => ({
  open: false,
  activeTab: "interface",
  requestedTab: null,

  openSettings: (tab) =>
    set({ open: true, activeTab: tab ?? "interface", requestedTab: tab ?? null }),

  closeSettings: () =>
    set({ open: false, requestedTab: null }),

  setActiveTab: (tab) =>
    set({ activeTab: tab }),
}));
