import { open } from "@tauri-apps/plugin-dialog";
import { convertFileSrc } from "@tauri-apps/api/core";
import { tCurrent } from "@/i18n";
import { logger } from "@/lib/logger";

export async function pickBackgroundImage() {
  const path = await open({
    title: tCurrent("选择背景图片"),
    multiple: false,
    filters: [
      { name: tCurrent("图片"), extensions: ["png", "jpg", "jpeg", "webp", "gif", "bmp", "svg"] },
    ],
  });
  if (!path) return null;
  const assetUrl = convertFileSrc(path);
  logger.info("FE/settings/interface", "选择背景图片", { path, assetUrl });
  return { backgroundImage: assetUrl, backgroundImagePath: path };
}
