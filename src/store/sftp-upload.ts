import { Channel } from "@tauri-apps/api/core";
import { create } from "zustand";
import { tCurrent } from "@/i18n";
import { invokeTauri } from "@/services/tauri";

interface SftpUploadOptions {
  uploadId: string;
  sessionId?: string;
  config: { host: string; [key: string]: unknown };
  files: { local_path: string; remote_path: string; is_dir: boolean }[];
  progressEvent: string;
}

interface SftpUploadResult {
  skippedIndices: number[];
  bytesSent: number;
}

interface UploadConflict {
  uploadId: string;
  requestId: string;
  localPath: string;
  remotePath: string;
}

export interface SftpUploadPrompt extends UploadConflict {
  host: string;
}

// Transfers can keep running while the sidebar is collapsed.
export const useSftpUploadPrompts = create<{ requests: SftpUploadPrompt[] }>(() => ({ requests: [] }));

export async function respondToUploadConflict(
  { uploadId, requestId }: SftpUploadPrompt,
  choice: "overwrite" | "skip" | "stop",
) {
  if (choice === "stop") {
    await invokeTauri("cancel_sftp_upload", { uploadId });
  } else {
    await invokeTauri("resolve_sftp_upload_conflict", {
      uploadId, requestId, overwrite: choice === "overwrite",
    });
  }
  useSftpUploadPrompts.setState(({ requests }) => ({
    requests: requests.filter((request) => request.requestId !== requestId),
  }));
}

export async function uploadSftpFiles(options: SftpUploadOptions) {
  const { uploadId, files, config } = options;
  let active = true;
  const onConflict = new Channel<UploadConflict>((conflict) => {
    if (!active || conflict.uploadId !== uploadId) return;
    useSftpUploadPrompts.setState(({ requests }) => ({
      requests: [...requests, { ...conflict, host: config.host }],
    }));
  });
  try {
    const result = await invokeTauri<SftpUploadResult>("sftp_upload_files", { ...options, onConflict });
    const skipped = new Set(result.skippedIndices);
    const uploaded = files.filter((_, index) => !skipped.has(index));
    const title = skipped.size
      ? tCurrent("已上传 {uploaded} 个文件，跳过 {skipped} 个文件", {
          uploaded: uploaded.filter((item) => !item.is_dir).length,
          skipped: skipped.size,
        })
      : tCurrent("上传完成");
    return {
      title,
      bytesSent: result.bytesSent,
      uploadedPaths: uploaded.map((item) => item.remote_path),
      skippedCount: skipped.size,
    };
  } finally {
    active = false;
    useSftpUploadPrompts.setState(({ requests }) => ({
      requests: requests.filter((request) => request.uploadId !== uploadId),
    }));
  }
}
