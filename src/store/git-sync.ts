import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { appStorage } from "@/services/appStorage";

interface GitSyncData {
  gitRepoPath: string;
  lastSyncTime: number | null;
}

interface GitSyncActions {
  setGitRepoPath: (path: string) => void;
  setLastSyncTime: (time: number) => void;
  resetGitSync: () => void;
}

export type GitSyncState = GitSyncData & GitSyncActions;

const defaultState: GitSyncData = {
  gitRepoPath: "",
  lastSyncTime: null,
};

export const useGitSyncStore = create<GitSyncState>()(
  persist(
    (set) => ({
      ...defaultState,
      setGitRepoPath: (path) => set((state) =>
        state.gitRepoPath === path ? state : { gitRepoPath: path, lastSyncTime: null }
      ),
      setLastSyncTime: (time) => set({ lastSyncTime: time }),
      resetGitSync: () => set(defaultState),
    }),
    {
      name: "lazy-term-git-sync",
      storage: createJSONStorage(() => appStorage),
      partialize: (state) => ({
        gitRepoPath: state.gitRepoPath,
        lastSyncTime: state.lastSyncTime,
      }),
    }
  )
);
