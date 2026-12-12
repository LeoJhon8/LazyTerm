import { create } from "zustand";
import type { SessionNode } from "@/store/ssh-profiles";
import { useSettingsStore } from "@/store/settings";

export type SftpPanelMode = "upload" | "download";
type SftpPanelVisibility = "inactive" | "expanded" | "collapsed";

interface OpenSftpPanelOptions {
  targetNode: SessionNode;
  mode: SftpPanelMode;
  sshSessionId?: string | null;
}

interface SftpPanelState {
  targetNode: SessionNode | null;
  mode: SftpPanelMode;
  sshSessionId: string | null;
  visibility: SftpPanelVisibility;
  transferActive: boolean;
  openPanel: (options: OpenSftpPanelOptions) => void;
  setMode: (mode: SftpPanelMode) => void;
  setVisibility: (visibility: SftpPanelVisibility) => void;
  setTransferActive: (active: boolean) => void;
}

export const useSftpPanelStore = create<SftpPanelState>()((set, get) => ({
  targetNode: null,
  mode: "download",
  sshSessionId: null,
  visibility: "inactive",
  transferActive: false,

  openPanel: ({ targetNode, mode, sshSessionId }) => {
    const { viewMode, setSettings } = useSettingsStore.getState();
    if (viewMode !== "normal") setSettings({ viewMode: "normal" });

    const state = get();
    if (state.transferActive) {
      set({ visibility: "expanded" });
      return;
    }
    set({
      targetNode,
      mode,
      sshSessionId: sshSessionId ?? null,
      visibility: "expanded",
    });
  },

  setMode: (mode) => set({ mode }),
  setVisibility: (visibility) => set({ visibility }),
  setTransferActive: (transferActive) => set({ transferActive }),
}));
