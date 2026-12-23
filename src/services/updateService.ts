import { getVersion } from "@tauri-apps/api/app";
import { invoke } from "@tauri-apps/api/core";
import { appFetch, AppProxyError, resolveAppRoute, type AppRoute } from "./appProxy";
import {
  compareVersions,
  GITEE_DOWNLOAD_BASE_URL,
  GITEE_INSTALLER_REGEX,
  GITEE_UPDATE_SERVER_URL,
  GITHUB_MANIFEST_INSTALLER_REGEX,
  GITHUB_RELEASES_API_URL,
  GITHUB_RELEASES_URL,
  INSTALLER_EXTENSION,
  IS_UPDATE_SUPPORTED,
  UPDATE_SOURCE_TIMEOUT_MS,
} from "@/config/update-config";
import { tCurrent } from "@/i18n";
import { IS_ANDROID } from "@/lib/platform";

export type UpdateCheckResult =
  | {
      status: "unsupported";
      currentVersion: string | null;
    }
  | {
      status: "up-to-date";
      currentVersion: string;
      latestVersion: string;
    }
  | {
      status: "available";
      currentVersion: string;
      latestVersion: string;
      downloadUrl: string;
      sha256?: string;
    };

export type AvailableUpdateResult = Extract<UpdateCheckResult, { status: "available" }>;

type Installer = {
  version: string;
  downloadUrl: string;
  assetName?: string;
  sha256?: string;
};

type GitHubRelease = {
  tag_name?: unknown;
  assets?: unknown;
};

type GitHubReleaseAsset = {
  name?: unknown;
  browser_download_url?: unknown;
};

function parseGitHubReleaseVersion(release: GitHubRelease): string | null {
  if (typeof release.tag_name !== "string") return null;
  return /^v?(\d+\.\d+\.\d+)$/.exec(release.tag_name)?.[1] ?? null;
}

function androidAssetMatchesArchitecture(name: string, architecture?: string): boolean {
  const normalizedName = name.toLowerCase();
  if (!normalizedName.includes("android")) return false;
  if (normalizedName.includes("universal")) return true;

  if (!architecture) return true;
  if (architecture === "aarch64") {
    return normalizedName.includes("arm64") || normalizedName.includes("aarch64");
  }
  if (architecture === "x86_64") {
    return normalizedName.includes("x86_64") || normalizedName.includes("x86-64");
  }
  return normalizedName.includes(architecture.toLowerCase());
}

export async function getCurrentAppVersion(): Promise<string | null> {
  try {
    return await getVersion();
  } catch {
    return null;
  }
}

export function findLatestInstaller(htmlText: string, androidArchitecture?: string): Installer | null {
  let latestVersion = "0.0.0";
  let latestDownloadPath = "";
  let match: RegExpExecArray | null;

  GITEE_INSTALLER_REGEX.lastIndex = 0;
  while ((match = GITEE_INSTALLER_REGEX.exec(htmlText)) !== null) {
    const fullHref = match[1];
    const parsedVersion = match[2];

    if (IS_ANDROID && !androidAssetMatchesArchitecture(fullHref, androidArchitecture)) {
      continue;
    }

    if (compareVersions(parsedVersion, latestVersion) > 0) {
      latestVersion = parsedVersion;
      latestDownloadPath = fullHref;
    }
  }
  GITEE_INSTALLER_REGEX.lastIndex = 0;

  if (latestVersion === "0.0.0" || !latestDownloadPath) {
    return null;
  }

  return {
    version: latestVersion,
    downloadUrl: latestDownloadPath.startsWith("http")
      ? latestDownloadPath
      : `${GITEE_DOWNLOAD_BASE_URL}${latestDownloadPath}`,
  };
}

export function findGitHubInstaller(release: GitHubRelease, androidArchitecture?: string): Installer | null {
  const version = parseGitHubReleaseVersion(release);
  if (!version || !Array.isArray(release.assets)) {
    return null;
  }

  const asset = (release.assets as GitHubReleaseAsset[]).find((item) => {
    if (typeof item?.name !== "string" || typeof item.browser_download_url !== "string"
      || !item.browser_download_url.trim()) return false;
    const normalizedName = item.name.toLowerCase();
    if ((!normalizedName.startsWith("lazyterm_") && !normalizedName.startsWith("lazyterm-"))
      || !normalizedName.endsWith(INSTALLER_EXTENSION)) {
      return false;
    }
    return !IS_ANDROID || androidAssetMatchesArchitecture(item.name, androidArchitecture);
  });

  if (!asset || typeof asset.name !== "string" || typeof asset.browser_download_url !== "string") {
    return null;
  }

  return {
    version,
    downloadUrl: asset.browser_download_url,
    assetName: asset.name,
  };
}

async function resolveAndroidArchitecture(): Promise<string | undefined> {
  if (!IS_ANDROID) return undefined;
  try {
    return await invoke<string>("get_android_arch");
  } catch {
    return undefined;
  }
}

class UpdateSourceError extends Error {}

function sourceErrorMessage(error: unknown): string {
  // 原始网络或解析异常可能包含重定向签名参数或响应正文。
  return error instanceof UpdateSourceError || error instanceof AppProxyError ? error.message : tCurrent("请求失败");
}

async function fetchUpdateText(route: AppRoute, url: string, accept: string): Promise<string> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), UPDATE_SOURCE_TIMEOUT_MS);

  try {
    const response = await appFetch(route, url, {
      headers: { Accept: accept },
      connectTimeout: UPDATE_SOURCE_TIMEOUT_MS,
      maxRedirections: 5,
      signal: controller.signal,
    });
    if (!response.ok) {
      void response.body?.cancel().catch(() => undefined);
      throw new UpdateSourceError(`HTTP ${response.status}`);
    }
    return await response.text();
  } catch (error) {
    if (controller.signal.aborted) throw new UpdateSourceError(tCurrent("更新请求超时"));
    throw error;
  } finally {
    window.clearTimeout(timeout);
  }
}

function* parseChecksums(text: string) {
  for (const line of text.split(/\r?\n/)) {
    const match = /^([a-f\d]{64})\s+\*?(.+)$/i.exec(line.trim());
    if (match) yield [match[2].trim(), match[1].toLowerCase()] as const;
  }
}

async function attachGitHubChecksum(route: AppRoute, release: GitHubRelease, installer: Installer): Promise<Installer> {
  if (!IS_ANDROID || !installer.assetName || !Array.isArray(release.assets)) {
    return installer;
  }

  const checksumAsset = (release.assets as GitHubReleaseAsset[]).find((item) => (
    typeof item?.name === "string"
    && item.name.toLowerCase() === "sha256sums.txt"
    && typeof item.browser_download_url === "string"
  ));
  if (!checksumAsset || typeof checksumAsset.browser_download_url !== "string") {
    return installer;
  }

  try {
    const text = await fetchUpdateText(route, checksumAsset.browser_download_url, "text/plain");
    const expectedName = installer.assetName.toLowerCase();
    for (const [name, sha256] of parseChecksums(text)) {
      if (name.toLowerCase() === expectedName) return { ...installer, sha256 };
    }
  } catch {
    // 校验文件不可用时仍允许下载；安装前还会强制校验 Android 包名和签名证书。
  }
  return installer;
}

async function getGitHubManifestInstaller(route: AppRoute, androidArchitecture?: string): Promise<Installer> {
  const text = await fetchUpdateText(route, `${GITHUB_RELEASES_URL}/latest/download/SHA256SUMS.txt`, "text/plain");
  for (const [assetName, sha256] of parseChecksums(text)) {
    const version = GITHUB_MANIFEST_INSTALLER_REGEX.exec(assetName)?.[1];
    if (!version || (IS_ANDROID && !androidAssetMatchesArchitecture(assetName, androidArchitecture))) {
      continue;
    }

    // 固定到清单中的版本，避免用户点击下载时 latest 已指向下一版。
    return {
      version,
      assetName,
      downloadUrl: `${GITHUB_RELEASES_URL}/download/v${version}/${assetName}`,
      sha256: IS_ANDROID ? sha256 : undefined,
    };
  }
  throw new UpdateSourceError(tCurrent("未找到有效的安装包"));
}

async function getGitHubInstaller(route: AppRoute, androidArchitecture?: string): Promise<Installer> {
  try {
    const text = await fetchUpdateText(route, GITHUB_RELEASES_API_URL, "application/vnd.github+json");
    const release = JSON.parse(text) as GitHubRelease;
    const installer = findGitHubInstaller(release, androidArchitecture);
    if (!installer) throw new UpdateSourceError(tCurrent("未找到有效的安装包"));
    return attachGitHubChecksum(route, release, installer);
  } catch (apiError) {
    try {
      return await getGitHubManifestInstaller(route, androidArchitecture);
    } catch (manifestError) {
      throw new UpdateSourceError(
        `GitHub API: ${sourceErrorMessage(apiError)}, SHA256SUMS.txt: ${sourceErrorMessage(manifestError)}`,
      );
    }
  }
}

async function getGiteeInstaller(route: AppRoute, androidArchitecture?: string): Promise<Installer> {
  const text = await fetchUpdateText(route, GITEE_UPDATE_SERVER_URL, "text/html");
  const installer = findLatestInstaller(text, androidArchitecture);
  if (!installer) throw new UpdateSourceError(tCurrent("未找到有效的安装包"));
  return installer;
}

async function getLatestInstaller(route: AppRoute, currentVersion: string, androidArchitecture?: string): Promise<Installer> {
  const [github, gitee] = await Promise.allSettled([
    getGitHubInstaller(route, androidArchitecture).then(async (installer) => {
      // Publish immediately, even while a slower mirror or permission prompt is pending.
      if (IS_ANDROID && installer.sha256) {
        await invoke("record_update_checksum", { url: installer.downloadUrl, sha256: installer.sha256 });
      }
      return installer;
    }),
    getGiteeInstaller(route, androidArchitecture),
  ]);

  if (github.status === "fulfilled") {
    return gitee.status === "fulfilled" && compareVersions(gitee.value.version, github.value.version) > 0
      ? gitee.value
      : github.value;
  }

  // Gitee 可能长期落后于上游，只能据此确认有新版，不能确认本机已是最新。
  if (gitee.status === "fulfilled") {
    if (compareVersions(gitee.value.version, currentVersion) > 0) return gitee.value;
    const message = tCurrent("无法确认最新版本。GitHub 查询失败，Gitee 没有比当前版本更新的安装包。");
    throw new Error(`${message} ${sourceErrorMessage(github.reason)}`);
  }

  const message = tCurrent("无法确认最新版本。GitHub 和 Gitee 均不可用。");
  throw new Error(`${message} ${sourceErrorMessage(github.reason)}, Gitee: ${sourceErrorMessage(gitee.reason)}`);
}

export async function checkForUpdate(onQueryStart?: () => void): Promise<UpdateCheckResult> {
  const currentVersion = await getCurrentAppVersion();

  if (!IS_UPDATE_SUPPORTED) {
    return {
      status: "unsupported",
      currentVersion,
    };
  }

  const resolvedCurrentVersion = currentVersion ?? "0.0.0";
  const androidArchitecture = await resolveAndroidArchitecture();

  const route = resolveAppRoute("updates");
  onQueryStart?.();
  const latestInstaller = await getLatestInstaller(route, resolvedCurrentVersion, androidArchitecture);

  if (compareVersions(latestInstaller.version, resolvedCurrentVersion) > 0) {
    return {
      status: "available",
      currentVersion: resolvedCurrentVersion,
      latestVersion: latestInstaller.version,
      downloadUrl: latestInstaller.downloadUrl,
      sha256: latestInstaller.sha256,
    };
  }

  return {
    status: "up-to-date",
    currentVersion: resolvedCurrentVersion,
    latestVersion: latestInstaller.version,
  };
}
