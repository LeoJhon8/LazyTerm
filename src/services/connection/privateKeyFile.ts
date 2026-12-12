import { open } from "@tauri-apps/plugin-dialog";
import { IS_IOS } from "@/lib/platform";

export function selectPrivateKeyFile(title: string) {
  return open({
    multiple: false,
    directory: false,
    title,
    ...(IS_IOS ? { fileAccessMode: "scoped" as const } : {
      filters: [{ name: "All Files", extensions: ["*"] }],
    }),
  });
}
