import { useId, useState } from "react";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { IS_UPDATE_SUPPORTED } from "@/config/update-config";
import { IS_DESKTOP } from "@/lib/platform";
import { saveProxyChoice, useAppProxyStore, type ProxyUse } from "@/store/app-proxy";
import { useI18n } from "@/i18n";
import { isNetworkPort, NETWORK_PORT_RANGE } from "@/lib/network-port";
import { directJump, isProxyCredential, isProxyHost, isSshProxy, proxyCredentialError, type SshProxy } from "@/lib/ssh-proxy";
import { sshProxyFailure } from "@/services/connection/connectionErrors";
import { useCredentialsStore } from "@/store/credentials";
import { useSshProfilesStore } from "@/store/ssh-profiles";
import { SettingsSection } from "./SettingsSection";

export function ProxyEditor({ initial, onClose, onSave }: {
  initial?: SshProxy;
  onClose: () => void;
  onSave: (id: string) => void;
}) {
  const { t } = useI18n();
  const id = useId();
  const [proxyId] = useState(() => initial?.id ?? crypto.randomUUID());
  const [name, setName] = useState(initial?.name ?? "");
  const [kind, setKind] = useState<SshProxy["kind"]>(initial?.kind ?? "socks5");
  const network = initial?.kind !== "jump" ? initial : undefined;
  const [host, setHost] = useState(network?.host ?? "");
  const [portDraft, setPort] = useState(network?.port.toString());
  const port = portDraft ?? (kind === "http" ? "8080" : "1080");
  const [credentialId, setCredentialId] = useState(network?.credentialId);
  const [profileId, setProfileId] = useState(initial?.kind === "jump" ? initial.profileId : "");
  const nodes = useSshProfilesStore((state) => state.nodes);
  const jumps = nodes.filter((node) => directJump(node));
  const credentials = useCredentialsStore((state) => state.credentials);
  const unlocked = useCredentialsStore((state) => state.status === "unlocked");
  const passwords = credentials.filter((c) => isProxyCredential(c, unlocked));
  const base = { id: proxyId, name: name.trim() };
  const draft: SshProxy = kind === "jump" ? { ...base, kind, profileId }
    : { ...base, kind, host: host.trim(), port: Number(port), credentialId };
  const missing = kind === "jump" ? !jumps.some((node) => node.id === profileId)
    : !!credentialId && !passwords.some((c) => c.id === credentialId);
  const credentialError = kind !== "jump" && proxyCredentialError(kind, passwords.find((c) => c.id === credentialId));
  const valid = isSshProxy(draft) && !missing && !credentialError;
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="grid-cols-1">
        <DialogHeader>
          <DialogTitle>{t(initial ? "编辑代理" : "新建代理")}</DialogTitle>
          <DialogDescription>{t("保存后可重复使用。SSH 跳板机仅用于 SSH 连接。")}</DialogDescription>
        </DialogHeader>
        <form className="connection-fields grid min-w-0 gap-4" onSubmit={(event) => {
          event.preventDefault();
          event.stopPropagation();
          if (!valid) return;
          useSshProfilesStore.setState(({ proxies }) => ({
            proxies: initial ? proxies.map((p) => p.id === proxyId ? draft : p) : [...proxies, draft],
          }));
          onSave(proxyId);
        }}>
          <div className="grid gap-1.5">
            <Label htmlFor={id + "-name"}>{t("名称")}</Label>
            <Input id={id + "-name"} required value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor={id + "-kind"}>{t("代理类型")}</Label>
            <Select value={kind} onValueChange={(next) => setKind(next as SshProxy["kind"])}>
              <SelectTrigger id={id + "-kind"}><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="socks5">SOCKS5</SelectItem>
                <SelectItem value="http">HTTP CONNECT</SelectItem>
                <SelectItem value="jump">{t("SSH 跳板机")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {kind === "jump" ? (
            <div className="grid min-w-0 gap-1.5">
              <Label htmlFor={id + "-jump"}>{t("SSH 跳板机")}</Label>
              <Select value={profileId} onValueChange={setProfileId} disabled={!jumps.length}>
                <SelectTrigger id={id + "-jump"}><SelectValue placeholder={t("选择直连 SSH 会话")} /></SelectTrigger>
                <SelectContent>
                  {jumps.map((node) => <SelectItem key={node.id} value={node.id}>{node.name} · {directJump(node)?.host}</SelectItem>)}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">{t("只能选择已保存且未使用代理的 SSH 连接。")}</p>
            </div>
          ) : (
            <>
              <div className="connection-endpoint">
                <div className="grid min-w-0 gap-1.5">
                  <Label htmlFor={id + "-host"}>{t("主机地址")}</Label>
                  <Input id={id + "-host"} required placeholder="127.0.0.1" value={host} onChange={(e) => setHost(e.target.value)} />
                  {host && !isProxyHost(host.trim()) && <p className="text-xs text-error-foreground">{t("请填写主机名或 IP 地址，不含协议和端口。")}</p>}
                </div>
                <div className="grid min-w-0 gap-1.5">
                  <Label htmlFor={id + "-port"}>{t("端口")}</Label>
                  <Input id={id + "-port"} type="number" required {...NETWORK_PORT_RANGE} value={port} onChange={(e) => setPort(e.target.value)} />
                </div>
              </div>
              {port && !isNetworkPort(Number(port)) && <p className="text-xs text-error-foreground">{t("端口必须是 1 到 65535 之间的整数")}</p>}
              <div className="grid min-w-0 gap-1.5">
                <Label htmlFor={id + "-auth"}>{t("代理认证")}</Label>
                <Select value={credentialId ? "id:" + credentialId : "none"} onValueChange={(value) => setCredentialId(value === "none" ? undefined : value.slice(3))}>
                  <SelectTrigger id={id + "-auth"}><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">{t("无需认证")}</SelectItem>
                    {passwords.map((c) => <SelectItem key={c.id} value={"id:" + c.id}>{c.name} · {c.username}</SelectItem>)}
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">{t("在凭据管理中添加含用户名和密码的共享凭据。代理认证未加密，请仅在可信网络中使用。")}</p>
              </div>
            </>
          )}
          {credentialError && <p role="alert" className="text-xs text-error-foreground">{sshProxyFailure(credentialError)?.summary}</p>}
          {missing && (kind === "jump" ? profileId : credentialId) && (
            <p role="alert" className="text-xs text-error-foreground">{t("引用已失效，请重新选择。")}</p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>{t("取消")}</Button>
            <Button type="submit" disabled={!valid}>{t("保存")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function AppProxyRow({ scope, label }: { scope: ProxyUse; label: string }) {
  const { t } = useI18n();
  const id = useId();
  const choice = useAppProxyStore((state) => state[scope]);
  const [saveFailed, setSaveFailed] = useState(false);
  const proxies = useSshProfilesStore((state) => state.proxies)
    .filter((proxy) => isSshProxy(proxy) && proxy.kind !== "jump");
  const selected = proxies.find((proxy) => choice === `proxy:${proxy.id}`);
  const missing = choice.startsWith("proxy:") && !selected;
  const credential = useCredentialsStore((state) => state.getCredential(selected?.credentialId));
  const unlocked = useCredentialsStore((state) => state.status === "unlocked");
  const problem = selected?.credentialId && (
    !unlocked || !isProxyCredential(credential, true)
      ? "SSH_PROXY_CREDENTIAL"
      : proxyCredentialError(selected.kind, credential)
  );
  const error = saveFailed ? t("无法保存应用代理设置，原选择未改变。")
    : choice === "proxy:" ? t("应用代理设置无法读取，请重新选择。")
    : missing ? t("引用已失效，请重新选择。") : problem && sshProxyFailure(problem)?.summary;
  return (
    <div className="settings-row flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <Label htmlFor={id} className="text-sm">{label}</Label>
        {error && <span role="alert" className="text-xs text-error-foreground">{error}</span>}
      </div>
      <Select value={choice} onValueChange={(value) => setSaveFailed(!saveProxyChoice(scope, value))}>
        <SelectTrigger id={id} aria-invalid={!!error} className="h-8 w-52 max-w-full"><SelectValue /></SelectTrigger>
        <SelectContent>
          {scope === "default"
            ? <SelectItem value="system">{t("跟随系统")}</SelectItem>
            : <SelectItem value="inherit">{t("跟随应用默认")}</SelectItem>}
          <SelectItem value="direct">{t("直连")}</SelectItem>
          {missing && <SelectItem value={choice} disabled>{t("代理不可用")}</SelectItem>}
          {proxies.map((proxy) => (
            <SelectItem key={proxy.id} value={`proxy:${proxy.id}`}>{proxy.name} · {proxy.kind === "http" ? "HTTP" : "SOCKS5"}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function ProxySettings() {
  const { t } = useI18n();
  return (
    <div className="flex flex-col gap-6">
      {(IS_UPDATE_SUPPORTED || IS_DESKTOP) && import.meta.env.MODE !== "prototype" && (
        <SettingsSection title={t("应用代理")}>
          <AppProxyRow scope="default" label={t("应用默认代理")} />
          {IS_UPDATE_SUPPORTED && <AppProxyRow scope="updates" label={t("检查更新与下载")} />}
          {IS_DESKTOP && <AppProxyRow scope="ai" label={t("AI 请求")} />}
          <p className="px-4 py-2.5 text-xs text-muted-foreground">{t("仅保存到本机。SSH 连接和 Git 同步不使用应用代理。")}</p>
        </SettingsSection>
      )}
      <SavedProxies />
    </div>
  );
}

function SavedProxies() {
  const { t } = useI18n();
  const proxies = useSshProfilesStore((state) => state.proxies);
  const nodes = useSshProfilesStore((state) => state.nodes);
  const [editor, setEditor] = useState<SshProxy | "new">();
  const [deleting, setDeleting] = useState<SshProxy>();
  return (
    <SettingsSection title={t("已保存的代理")}>
      <div className="settings-row flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <p className="flex-1 text-ui text-muted-foreground">{t("SSH 默认直连，可在连接表单中单独选择代理。")}</p>
        <Button size="sm" onClick={() => setEditor("new")}><Plus className="size-4" />{t("新建代理")}</Button>
      </div>
      {proxies.map((proxy) => {
        const node = proxy.kind === "jump" ? nodes.find((n) => n.id === proxy.profileId) : undefined;
        const detail = proxy.kind === "jump"
          ? t("SSH 跳板机") + " · " + (directJump(node) ? node?.name : t("引用已失效，请重新选择。"))
          : (proxy.kind === "http" ? "HTTP CONNECT" : "SOCKS5") + " · " + proxy.host + ":" + proxy.port;
        return (
          <div key={proxy.id} className="settings-row flex items-center gap-2 px-4 py-2">
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm">{proxy.name}</p>
              <p className="break-all text-xs text-muted-foreground">{detail}</p>
            </div>
            <Button variant="ghost" size="icon" aria-label={t("编辑") + " " + proxy.name} onClick={() => setEditor(proxy)}><Pencil className="size-4" /></Button>
            <Button variant="ghost" size="icon" aria-label={t("删除") + " " + proxy.name} onClick={() => setDeleting(proxy)}><Trash2 className="size-4 text-destructive" /></Button>
          </div>
        );
      })}
      {editor && <ProxyEditor initial={editor === "new" ? undefined : editor} onClose={() => setEditor(undefined)} onSave={() => setEditor(undefined)} />}
      <AlertDialog open={!!deleting} onOpenChange={(open) => { if (!open) setDeleting(undefined); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("删除代理“{name}”？", { name: deleting?.name })}</AlertDialogTitle>
            <AlertDialogDescription>{t("使用此代理的连接和应用设置需要重新选择。已保存的凭据会保留。")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("取消")}</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive text-destructive-foreground hover:bg-destructive/90" onClick={() => {
              useSshProfilesStore.setState(({ proxies }) => ({ proxies: proxies.filter((p) => p.id !== deleting?.id) }));
            }}>{t("删除")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SettingsSection>
  );
}
