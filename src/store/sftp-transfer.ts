import { Channel } from "@tauri-apps/api/core";
import { create } from "zustand";
import { invokeTauri, invokeTauriBackground } from "@/services/tauri";
import type { SftpPanelMode } from "./sftp-panel";

export interface TransferProgress {
  fileName: string;
  fileSize: number;
  fileTransferred: number;
  overallTotal: number;
  overallTransferred: number;
}

export interface TransferRequest {
  transferId: string;
  sessionId: string;
  host: string;
}

interface TransferConflict {
  transferId: string;
  requestId: string;
  localPath: string;
  remotePath: string;
  localSymlink: boolean;
}

export interface SftpPrompt extends TransferConflict {
  host: string;
  kind: SftpPanelMode;
}

// Transfers can keep running while the sidebar is collapsed.
export const useSftpPrompts = create<{ requests: SftpPrompt[] }>(() => ({ requests: [] }));

export async function respondToTransferConflict(
  { transferId, requestId }: SftpPrompt,
  choice: "overwrite" | "skip" | "stop",
) {
  if (choice === "stop") {
    await cancelTransfer(transferId);
  } else {
    await invokeTauri("resolve_sftp_conflict", {
      transferId, requestId, overwrite: choice === "overwrite",
    });
  }
  useSftpPrompts.setState(({ requests }) => ({
    requests: requests.filter((request) => request.requestId !== requestId),
  }));
}

export function cancelTransfer(transferId: string) {
  return invokeTauri<void>("cancel_sftp_transfer", { transferId });
}

export type TransferItems =
  | { kind: "upload"; files: { local_path: string; remote_path: string; is_dir: boolean }[]; total: number }
  | { kind: "download"; remotePaths: string[]; localDir: string };

export async function runTransfer(
  { transferId, sessionId, host }: TransferRequest,
  items: TransferItems,
  update: (payload: TransferProgress) => void,
) {
  let active = true;
  const onConflict = new Channel<TransferConflict>((conflict) => {
    if (!active || conflict.transferId !== transferId) return;
    useSftpPrompts.setState(({ requests }) => ({
      requests: [...requests, { ...conflict, host, kind: items.kind }],
    }));
  });
  const onProgress = new Channel<TransferProgress>((payload) => {
    if (active) update(payload);
  });
  const cancelOnUnload = () => invokeTauriBackground("cancel_sftp_transfer", { transferId });
  window.addEventListener("pagehide", cancelOnUnload);
  const args = { transferId, sessionId, onConflict, onProgress };
  try {
    if (items.kind === "download") {
      const { downloaded, skipped } = await invokeTauri<{ downloaded: number; skipped: number }>(
        "sftp_download", { ...args, remotePaths: items.remotePaths, localDir: items.localDir },
      );
      return { completed: downloaded, skipped, paths: items.remotePaths };
    }
    const { skippedIndices } = await invokeTauri<{ skippedIndices: number[] }>(
      "sftp_upload_files", { ...args, files: items.files },
    );
    const skipped = new Set(skippedIndices);
    const uploaded = items.files.filter((_, index) => !skipped.has(index));
    return {
      completed: uploaded.filter((item) => !item.is_dir).length,
      skipped: skipped.size,
      paths: uploaded.map((item) => item.remote_path),
    };
  } finally {
    active = false;
    window.removeEventListener("pagehide", cancelOnUnload);
    useSftpPrompts.setState(({ requests }) => ({
      requests: requests.filter((request) => request.transferId !== transferId),
    }));
  }
}
