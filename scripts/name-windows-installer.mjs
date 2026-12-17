import { existsSync, readFileSync, renameSync } from "node:fs";
import { fileURLToPath } from "node:url";

// Match the Windows release asset name without reusing the Explorer cache
// entry of the pre-branding NSIS installer. Leave older versions alone.
if (process.platform === "win32") {
  const root = new URL("../src-tauri/", import.meta.url);
  const { productName, version } = JSON.parse(readFileSync(new URL("tauri.conf.json", root), "utf8"));
  const folder = new URL("target/release/bundle/nsis/", root);
  const base = `${productName}_${version}`;
  const source = new URL(`${base}_x64-setup.exe`, folder);
  const output = new URL(`${base}_windows_x64-setup.exe`, folder);
  if (existsSync(source)) {
    renameSync(source, output);
    console.log(`Windows installer: ${fileURLToPath(output)}`);
  }
}
