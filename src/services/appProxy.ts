import { invoke } from "@tauri-apps/api/core";
import { fetch as tauriFetch, type ClientOptions } from "@tauri-apps/plugin-http";
import { tCurrent } from "@/i18n";
import { isSshProxy } from "@/lib/ssh-proxy";
import { useAppProxyStore } from "@/store/app-proxy";
import { useSshProfilesStore } from "@/store/ssh-profiles";
import { sshProxyFailure } from "./connection/connectionErrors";
import { resolveProxyAuth } from "./connection/proxyAuth";

export type AppRoute =
  | { mode: "system" | "direct" }
  | { mode: "proxy"; kind: "http" | "socks5"; host: string; port: number; auth?: { username: string; password: string } };

export class AppProxyError extends Error {}

// Never persist, log or put decrypted credentials into a URL.
export function resolveAppRoute(use: "updates" | "ai"): AppRoute {
  const settings = useAppProxyStore.getState();
  const choice = settings[use] === "inherit" ? settings.default : settings[use];
  if (choice === "system" || choice === "direct") return { mode: choice };
  if (choice === "proxy:") throw new AppProxyError(tCurrent("应用代理设置无法读取，请重新选择。"));
  const id = choice.slice("proxy:".length);
  const proxy = useSshProfilesStore.getState().proxies.find((item) => item.id === id);
  const invalid = tCurrent("应用代理不可用，请在代理管理中重新选择。");
  if (!isSshProxy(proxy) || proxy.kind === "jump") throw new AppProxyError(invalid);
  try {
    const host = proxy.host.includes(":") && !proxy.host.startsWith("[") ? `[${proxy.host}]` : proxy.host;
    const hostname = new URL(`http://${host}`).hostname;
    if (!hostname.startsWith("[") && !/^[a-z0-9._-]+$/i.test(hostname)) throw new Error(invalid);
    return { mode: "proxy", kind: proxy.kind, host: hostname, port: proxy.port, auth: resolveProxyAuth(proxy) };
  } catch (error) {
    const failure = error instanceof Error && sshProxyFailure(error.message);
    throw new AppProxyError(failure ? failure.summary : invalid);
  }
}

export function appRequestError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  switch (message) {
    case "APP_PROXY_INVALID": return tCurrent("应用代理不可用，请在代理管理中重新选择。");
    case "APP_PROXY_REQUEST": return tCurrent("通过代理请求失败，请检查代理和目标服务。");
    case "APP_PROXY_AUTH": return tCurrent("代理认证失败，请检查代理凭据。");
    case "APP_PROXY_UNREACHABLE": return tCurrent("无法连接代理服务器。");
    case "APP_PROXY_TARGET": return tCurrent("代理无法连接目标主机。");
    case "APP_PROXY_FORWARD": return tCurrent("代理拒绝转发到目标主机。");
    case "APP_REQUEST_FAILED": return tCurrent("请求失败");
    case "APP_PROXY_PROTOCOL": return tCurrent("代理协议协商失败。");
    case "APP_PROXY_SYSTEM": return tCurrent("无法读取 Android 系统代理设置。");
    case "APP_REQUEST_TIMEOUT": return tCurrent("网络请求超时，请检查连接后重试。");
    case "APP_DOWNLOAD_INCOMPLETE": return tCurrent("更新包不完整，请重新下载。");
    case "APP_APK_CHECKSUM": return tCurrent("安装包校验失败，请重新下载。");
    case "APP_UPDATE_INVALID": return tCurrent("更新包丢失或无效，请重新下载。");
    case "APP_UPDATE_BUSY": return tCurrent("更新包正在使用，请稍后重试。");
    case "APP_UPDATE_RETRY": return tCurrent("暂时无法读取或检查更新包，请稍后重试。");
    case "APP_DMG_VERIFY": return tCurrent("无法验证磁盘映像，请重试或重新下载。");
    case "APP_DMG_OPEN": return tCurrent("无法打开磁盘映像，请重试或重新下载。");
    default: return message;
  }
}

type HttpEvent =
  | { type: "headers"; status: number; content_type: string }
  | { type: "data"; data: number[] }
  | { type: "end" }
  | { type: "error"; code: string };

async function nativeFetch(route: AppRoute, url: string, init: RequestInit): Promise<Response> {
  const signal = init.signal;
  const aborted = () => new DOMException("Aborted", "AbortError");
  if (signal?.aborted) throw aborted();
  const headers = new Headers(init.headers);
  const request = {
    route, url, accept: headers.get("Accept") ?? "*/*",
    authorization: headers.get("Authorization"), body: init.body,
  };
  const started = invoke<number>("start_app_request", { request });
  let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
  let finished = false;
  const finish = (cancel: boolean) => {
    if (finished) return;
    finished = true;
    signal?.removeEventListener("abort", abort);
    window.removeEventListener("pagehide", abort);
    if (cancel) void started.then((id) => invoke("cancel_app_request", { id })).catch(() => undefined);
  };
  const abort = () => {
    finish(true);
    controller?.error(aborted());
  };
  const read = async () => {
    const id = await started;
    if (finished) throw aborted();
    const event = await invoke<HttpEvent>("read_app_response", { id });
    if (event.type === "error") {
      finish(false);
      throw new AppProxyError(appRequestError(event.code));
    }
    return event;
  };
  const failure = (err: unknown) => {
    finish(true);
    if (signal?.aborted) return aborted();
    return err instanceof AppProxyError ? err : new AppProxyError(tCurrent("请求失败"));
  };

  try {
    if (signal?.aborted) throw aborted();
    signal?.addEventListener("abort", abort, { once: true });
    window.addEventListener("pagehide", abort, { once: true });
    const head = await read();
    if (finished || head.type !== "headers") throw new Error();
    const noBody = [204, 205, 304].includes(head.status);
    if (noBody) finish(true);
    const body = noBody ? null : new ReadableStream<Uint8Array>({
      start(stream) { controller = stream; },
      async pull(stream) {
        try {
          const event = await read();
          if (finished) return;
          if (event.type === "data") {
            stream.enqueue(new Uint8Array(event.data));
          } else if (event.type === "end") {
            finish(false);
            stream.close();
          } else {
            throw new Error();
          }
        } catch (err) {
          stream.error(failure(err));
        }
      },
      cancel() { finish(true); },
    });
    return new Response(body, { status: head.status, headers: { "Content-Type": head.content_type } });
  } catch (err) {
    throw failure(err);
  }
}

export function appFetch(route: AppRoute, url: string, init: RequestInit & ClientOptions) {
  if (import.meta.env.MODE === "prototype") return tauriFetch(url, init);
  return nativeFetch(route, url, init);
}
