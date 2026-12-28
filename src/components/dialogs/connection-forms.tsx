import { HoverTooltip } from "@/components/ui/tooltip";
/**
 * 连接配置表单组件 — 供新建、临时连接和编辑弹窗共享
 * 包含本地终端、SSH、RDP、VNC、串口和 Telnet 表单
 */
import { useState, useEffect, useId, useLayoutEffect, useRef, type ComponentProps, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PathInput } from "@/components/ui/path-input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Separator } from "@/components/ui/separator";
import { Slider } from "@/components/ui/slider";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { open as openFileDialog } from "@tauri-apps/plugin-dialog";
import { readTextFile } from "@tauri-apps/plugin-fs";
import { Check, ChevronDown, Eye, EyeOff, KeyRound, PencilLine, RotateCw, Settings } from "lucide-react";
import { invokeTauri } from "@/services/tauri";
import { logger } from "@/lib/logger";
import { isNetworkPort, NETWORK_PORT_RANGE } from "@/lib/network-port";
import { isReusableCredential, isSessionCredential } from "@/lib/credential-vault";
import { cn } from "@/lib/utils";
import { ListFeedback, type LoadState } from "@/components/ui/feedback";
import { useI18n } from "@/i18n";
import { useCredentialsStore } from "@/store/credentials";
import { useSettingsStore } from "@/store/settings";
import { ProxyEditor } from "@/components/settings/ProxySettings";
import { sshProxyFailure } from "@/services/connection/connectionErrors";
import { directJump, isProxyCredential, isSshProxy, proxyCredentialError } from "@/lib/ssh-proxy";
import { useSshProfilesStore } from "@/store/ssh-profiles";
import { useSettingsDialogStore } from "@/store/settings-dialog";
import { resolveRdpBackend } from "@/lib/rdp-backend";
import type { Credential } from "@/types/credential";
import {
  getAvailableShells,
  getLocalTerminalDirectory,
  getWslShellDistribution,
  isWslShell,
  parseWslNetworkPath,
  type LocalTerminalDirectory,
} from "@/services/shellService";
import type {
  SSHConfig,
  RDPConfig,
  VNCConfig,
  SerialConfig,
  TelnetConfig,
  LocalConfig,
} from "@/types/terminal";
import type { ShellInfo } from "@/types/shell";
import { IS_MOBILE } from "@/lib/platform";
import { selectPrivateKeyFile } from "@/services/connection/privateKeyFile";
import { ConnectionFormLayout, type SubmitLabel } from "./connection-dialog-layout";
import { canSubmitConnectionForm } from "./connection-form-validation";
import { LocalAdminOption } from "./LocalAdminOption";
import { ShellPicker } from "./ShellPicker";

/* ==================== 通用表单字段布局 ==================== */
export function FormField({
  label,
  htmlFor,
  required,
  description,
  children,
  stacked = false,
}: {
  label: string;
  htmlFor?: string;
  required?: boolean;
  description?: string;
  children: React.ReactNode;
  stacked?: boolean;
}) {
  return (
    <div className={cn("grid min-w-0 items-start", stacked ? "gap-1.5" : "gap-2 sm:grid-cols-4 sm:gap-4")}>
      <Label htmlFor={htmlFor} className={cn(
        "text-left text-ui leading-5",
        !stacked && "sm:pt-2.5 sm:text-right",
      )}>
        {label}
        {required && <span className="text-destructive ml-0.5">*</span>}
      </Label>
      <div className={cn("min-w-0 space-y-1.5", !stacked && "sm:col-span-3")}>
        {children}
        {description && <p className="text-xs leading-relaxed text-muted-foreground">{description}</p>}
      </div>
    </div>
  );
}

function ConnectionField(props: Omit<ComponentProps<typeof FormField>, "stacked">) {
  return <FormField {...props} stacked />;
}

function NetworkPortInput({ id, value, onChange }: {
  id: string;
  value: string;
  onChange: (port: string) => void;
}) {
  const { t } = useI18n();
  const invalid = value !== "" && !isNetworkPort(Number(value));
  return (
    <>
      <Input
        id={id}
        type="number"
        {...NETWORK_PORT_RANGE}
        required
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={invalid}
        aria-describedby={invalid ? `${id}-error` : undefined}
      />
      {invalid && <p id={`${id}-error`} className="text-xs text-error-foreground">{t("端口必须是 1 到 65535 之间的整数")}</p>}
    </>
  );
}

type NetworkAddressProps = {
  id: string;
  host: string;
  port: string;
  nickname: string;
  onHostChange: (value: string) => void;
  onPortChange: (value: string) => void;
  onNicknameChange: (value: string) => void;
};

export function NetworkAddressFields({
  id, host, port, nickname, onHostChange, onPortChange, onNicknameChange, showNickname = true,
}: NetworkAddressProps & { showNickname?: boolean }) {
  const { t } = useI18n();

  return (
    <>
      <div className="connection-endpoint">
        <ConnectionField label={t("主机地址")} htmlFor={`${id}-host`} required>
          <Input id={`${id}-host`} value={host} onChange={(event) => onHostChange(event.target.value)} required />
        </ConnectionField>
        <ConnectionField label={t("端口")} htmlFor={`${id}-port`} required>
          <NetworkPortInput id={`${id}-port`} value={port} onChange={onPortChange} />
        </ConnectionField>
      </div>
      {showNickname && (
        <ConnectionField label={t("名称")} htmlFor={`${id}-nickname`}>
          <Input
            id={`${id}-nickname`}
            value={nickname}
            onChange={(event) => onNicknameChange(event.target.value)}
            placeholder={t("留空时使用主机地址")}
          />
        </ConnectionField>
      )}
    </>
  );
}

function AuthenticationSection({
  id,
  children,
}: {
  id: string;
  children: React.ReactNode;
}) {
  const { t } = useI18n();

  return (
    <section aria-labelledby={id} className="grid min-w-0 grid-cols-1 gap-3 border-t border-(--connection-divider) pt-3">
      <h3 id={id} className="text-ui font-semibold leading-5">{t("身份认证")}</h3>
      {children}
    </section>
  );
}

function usePasswordReveal(id: string, allowed: boolean, credential?: Credential) {
  const { t } = useI18n();
  const [visibleFor, setVisibleFor] = useState<string>();
  const target = credential ? `credential:${credential.id}:${credential.updatedAt}` : "manual";
  const revealed = allowed && visibleFor === target;
  if (visibleFor && !revealed) setVisibleFor(undefined);

  const Icon = revealed ? EyeOff : Eye;
  const label = revealed ? t("隐藏密码") : t("显示密码");
  const revealButton = allowed && (
    <HoverTooltip content={label}>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="h-8 w-8"
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setVisibleFor(revealed ? undefined : target)}
        aria-label={label}
        aria-controls={id}
      >
        <Icon className="h-4 w-4" />
      </Button>
    </HoverTooltip>
  );
  return { revealed, revealButton };
}

function PasswordInput({
  id,
  value,
  onChange,
  placeholder,
  autoFocus,
  savedCredential,
  allowReveal = true,
  joined = false,
}: {
  id: string;
  value: string;
  onChange: React.ChangeEventHandler<HTMLInputElement>;
  placeholder?: string;
  autoFocus?: boolean;
  savedCredential?: Credential;
  allowReveal?: boolean;
  joined?: boolean;
}) {
  const { revealed, revealButton } = usePasswordReveal(id, allowReveal, savedCredential);
  const preview = revealed && savedCredential;

  return (
    <div className={cn("relative", joined && "h-full min-w-0 flex-1")}>
      <Input
        id={id}
        type={revealed ? "text" : "password"}
        value={preview ? preview.password : value}
        onChange={preview ? undefined : onChange}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        autoFocus={autoFocus}
        readOnly={Boolean(preview)}
        className={cn(
          "password-input-native-reveal-hidden",
          joined && "h-full border-0 bg-transparent focus-visible:ring-0",
          joined && (!allowReveal || savedCredential) && "placeholder:font-medium placeholder:text-foreground",
          allowReveal && "pr-10",
        )}
      />
      {revealButton && <div className="absolute right-1 top-1/2 flex -translate-y-1/2">{revealButton}</div>}
    </div>
  );
}

function usePasswordAccess(originalId?: string, credential?: Credential) {
  const isVaultUnlocked = useCredentialsStore((state) => state.status === "unlocked");
  const allowed = useSettingsStore((state) => state.allowSavedPasswordReveal === true);
  const canRevealSavedPassword = allowed && isVaultUnlocked;
  const savedCredential = canRevealSavedPassword && originalId && credential?.id === originalId
    && credential.type === "password" && credential.password ? credential : undefined;
  return { isVaultUnlocked, canRevealSavedPassword, savedCredential };
}

export type RemotePassword = { credentialId?: string; password?: string };

type RemotePasswordProps = {
  auth: RemotePassword;
  initialAuth?: RemotePassword;
  onAuthChange: (auth: RemotePassword) => void;
};

export function remotePasswordConfig(auth: RemotePassword, originalId?: string): RemotePassword {
  if (auth.credentialId) return { credentialId: auth.credentialId, password: undefined };

  // 手动改密时只传回原会话凭据的 ID，能否原地更新仍由保险库按引用情况判断。
  const original = auth.password && originalId
    ? useCredentialsStore.getState().getCredential(originalId)
    : undefined;
  const sessionCredential = original && isSessionCredential(original) ? original : undefined;
  if (sessionCredential && sessionCredential.password === auth.password) {
    return { credentialId: sessionCredential.id, password: undefined };
  }
  return {
    credentialId: sessionCredential?.id,
    password: auth.password || undefined,
  };
}

function RemoteCredentialInput({
  id,
  auth,
  initialAuth,
  placeholder,
  onAuthChange,
  onUsernameChange,
}: RemotePasswordProps & {
  id: string;
  placeholder: string;
  onUsernameChange?: (username: string) => void;
}) {
  const { t } = useI18n();
  const credentials = useCredentialsStore((state) => state.credentials);
  const openSettings = useSettingsDialogStore((state) => state.openSettings);
  const controlRef = useRef<HTMLDivElement>(null);
  const [menuWidth, setMenuWidth] = useState<number>();
  const availableCredentials = credentials.filter(
    (credential) => credential.type === "password" && isReusableCredential(credential),
  );
  const selectedCredential = credentials.find(
    (credential) => credential.type === "password" && credential.id === auth.credentialId,
  );
  const sessionPasswordCredential = initialAuth?.credentialId
    ? credentials.find((credential) => credential.id === initialAuth.credentialId
      && credential.type === "password" && isSessionCredential(credential))
    : undefined;
  const { isVaultUnlocked, canRevealSavedPassword, savedCredential } = usePasswordAccess(
    initialAuth?.credentialId, selectedCredential,
  );
  const usingSessionPassword = sessionPasswordCredential && auth.credentialId === sessionPasswordCredential.id;
  const showChangeCredential = Boolean(auth.credentialId) && !usingSessionPassword;
  const hasSavedPassword = Boolean(sessionPasswordCredential || initialAuth?.password);
  // 只有尚未编辑时才回填原密码，清空后的空字符串必须保留。
  const password = usingSessionPassword && isVaultUnlocked ? sessionPasswordCredential.password : auth.password;

  useLayoutEffect(() => {
    const control = controlRef.current;
    if (!control) return;

    // Radix anchors the menu to the small trigger. Size it against the full input instead.
    const updateMenuWidth = () => setMenuWidth(control.offsetWidth);
    updateMenuWidth();
    const observer = new ResizeObserver(updateMenuWidth);
    observer.observe(control);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={controlRef}
      className="flex h-10 min-w-0 items-center rounded-md border border-input bg-background/65 transition-colors focus-within:border-focus-edge focus-within:ring-focus focus-within:ring-ring"
    >
      <PasswordInput
        id={id}
        value={showChangeCredential ? "" : password ?? ""}
        placeholder={showChangeCredential ? selectedCredential?.name ?? t("所选凭据不可用，请重新选择。") : placeholder}
        onChange={(event) => onAuthChange({ password: event.target.value })}
        savedCredential={showChangeCredential ? savedCredential : undefined}
        allowReveal={showChangeCredential ? Boolean(savedCredential) : !hasSavedPassword || canRevealSavedPassword}
        joined
      />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 shrink-0 gap-1.5 rounded-none border-0 border-l border-border/70 px-2.5 text-muted-foreground hover:bg-transparent hover:text-foreground data-[state=open]:text-primary [&_svg]:size-3.5"
            aria-label={showChangeCredential ? t("更换凭据") : t("选择凭据")}
          >
            <KeyRound aria-hidden="true" />
            {showChangeCredential ? t("更换") : t("选择凭据")}
            <ChevronDown aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="max-h-(--radix-dropdown-menu-content-available-height) w-56 min-w-0 max-w-(--radix-dropdown-menu-content-available-width) overflow-y-auto"
          style={menuWidth ? { width: menuWidth } : undefined}
        >
          <DropdownMenuItem
            className="selectable-row selection-label gap-2 py-1.5"
            data-selected={!showChangeCredential}
            onSelect={() => onAuthChange({ password: auth.password })}
          >
            <PencilLine className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            {t("手动输入")}
          </DropdownMenuItem>
          {availableCredentials.length > 0 && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuRadioGroup value={selectedCredential?.id ?? ""}>
                {availableCredentials.map((credential) => (
                  <DropdownMenuRadioItem
                    key={credential.id}
                    value={credential.id}
                    textValue={credential.name}
                    className="gap-2 rounded-md px-2.5 [&>span:first-child]:hidden"
                    onSelect={() => {
                      onAuthChange({ credentialId: credential.id });
                      if (credential.username) onUsernameChange?.(credential.username);
                    }}
                  >
                    <KeyRound className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="selection-label block truncate">{credential.name}</span>
                      {onUsernameChange && credential.username && (
                        <span className="block truncate text-xs text-muted-foreground">{credential.username}</span>
                      )}
                    </span>
                    {credential.id === selectedCredential?.id && (
                      <Check className="size-4 shrink-0 text-primary" aria-hidden="true" />
                    )}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem className="gap-2 py-1.5" onSelect={() => openSettings("credentials")}>
            <Settings className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            {t("凭据管理")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

/* ==================== 本地终端表单 ==================== */
export function LocalForm({
  onSubmit,
  submitLabel,
  initialConfig,
  beforeFields,
}: {
  onSubmit: (config: LocalConfig) => void;
  submitLabel: SubmitLabel;
  initialConfig?: LocalConfig;
  beforeFields?: ReactNode;
}) {
  const { t } = useI18n();
  const defaultShell = useSettingsStore((state) => state.defaultShell);
  const [shellState, setShellState] = useState<LoadState>("loading");
  const [availableShells, setAvailableShells] = useState<ShellInfo[]>([]);
  const [shell, setShell] = useState(initialConfig?.shell ?? defaultShell);
  const [nickname, setNickname] = useState(initialConfig?.nickname ?? "");
  const [cwd, setCwd] = useState(initialConfig?.cwd);
  const [shellDirectory, setShellDirectory] = useState<{ shell: string; directory: LocalTerminalDirectory }>();
  const [startupCommand, setStartupCommand] = useState(initialConfig?.startupCommand ?? "");
  const [interactiveStartup, setInteractiveStartup] = useState(initialConfig?.interactiveStartup ?? false);
  const [admin, setAdmin] = useState(initialConfig?.admin ?? false);
  const interactiveStartupId = useId();
  const hasStartupCommand = Boolean(startupCommand.trim());
  const directory = shellDirectory?.shell === shell ? shellDirectory.directory : undefined;
  const cwdValue = cwd ?? directory?.path ?? "";
  const enteredDirectory = cwdValue.trim();
  const isWsl = isWslShell(shell);
  const distribution = directory?.wslDistribution ?? getWslShellDistribution(shell);
  const wslNetworkPath = isWsl ? parseWslNetworkPath(enteredDirectory) : undefined;
  const directoryMismatch = Boolean(distribution && wslNetworkPath
    && wslNetworkPath.distribution.toLowerCase() !== distribution.toLowerCase());
  const workingDirectory = distribution && !directoryMismatch && wslNetworkPath
    ? wslNetworkPath.path
    : enteredDirectory;

  useEffect(() => {
    let cancelled = false;
    getAvailableShells()
      .then((shells) => {
        if (cancelled) return;
        setAvailableShells(shells);
        setShellState("ready");
        setShell((current) => current || shells[0]?.path || "");
      })
      .catch((error) => {
        if (!cancelled) setShellState("error");
        logger.error("FE/dialog/connection-forms/local", "获取 Shell 列表失败", { error });
      });

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    setShell(initialConfig?.shell ?? defaultShell);
    setNickname(initialConfig?.nickname ?? "");
    setCwd(initialConfig?.cwd);
    setStartupCommand(initialConfig?.startupCommand ?? "");
    setInteractiveStartup(initialConfig?.interactiveStartup ?? false);
    setAdmin(initialConfig?.admin ?? false);
  }, [defaultShell, initialConfig]);

  useEffect(() => {
    if (!shell || import.meta.env.MODE === "prototype") return;

    let cancelled = false;
    getLocalTerminalDirectory(shell)
      .then((directory) => {
        if (!cancelled) setShellDirectory({ shell, directory });
      })
      .catch((error) => {
        if (!cancelled) logger.warn("FE/dialog/connection-forms/local", "获取工作目录失败", { error });
      });

    return () => { cancelled = true; };
  }, [shell]);

  const handleShellChange = (nextShell: string) => {
    if (nextShell !== shell && (isWsl || isWslShell(nextShell))) setCwd(undefined);
    setShell(nextShell);
  };

  const handleSelectCwd = async () => {
    try {
      let defaultPath = workingDirectory || directory?.path;
      if (isWsl) {
        defaultPath = "\\\\wsl.localhost\\";
        if (distribution) {
          const linuxPath = !directoryMismatch && workingDirectory.startsWith("/")
            ? workingDirectory
            : directory?.path ?? "/";
          defaultPath += distribution + linuxPath.replaceAll("/", "\\");
        }
      }
      const selected = await openFileDialog({
        directory: true,
        multiple: false,
        title: t("选择工作目录"),
        defaultPath,
      });
      if (selected && typeof selected === "string") {
        const wslPath = isWsl ? parseWslNetworkPath(selected) : undefined;
        setCwd(wslPath && distribution && wslPath.distribution.toLowerCase() === distribution.toLowerCase()
          ? wslPath.path
          : selected);
      }
    } catch (error) {
      logger.error("FE/dialog/connection-forms/local", "选择目录失败", { error });
    }
  };

  const handleSubmit = () => {
    if (!shell || directoryMismatch) return;
    const selectedShell = availableShells.find((item) => item.path === shell);
    const shellName = shell.split(/[/\\]/).pop()?.replace(/\.exe$/i, "");
    onSubmit({
      shell,
      nickname: nickname.trim() || selectedShell?.name || shellName || t("本地终端"),
      cwd: workingDirectory || undefined,
      startupCommand: hasStartupCommand ? startupCommand : undefined,
      interactiveStartup: hasStartupCommand && interactiveStartup ? true : undefined,
      admin,
    });
  };

  const shellOptions = availableShells.some((item) => item.path === shell) || !shell
    ? availableShells
    : [{ name: shell, path: shell, icon_type: "terminal" }, ...availableShells];

  return (
    <ConnectionFormLayout onSubmit={handleSubmit} submitLabel={submitLabel} disabled={!shell || directoryMismatch}>
      {beforeFields}
      <ShellPicker state={shellState} shells={shellOptions} value={shell} onChange={handleShellChange} showLabel />
      <LocalAdminOption checked={admin} onCheckedChange={setAdmin} />
      <ConnectionField label={t("名称")} description={t("留空时使用 Shell 名称")}>
        <Input value={nickname} onChange={(event) => setNickname(event.target.value)} />
      </ConnectionField>
      <ConnectionField label={t("工作目录")} description={isWsl ? t("可填写 Linux 路径，例如 /home/user/project。") : undefined}>
        <PathInput
          value={cwdValue}
          onChange={(event) => setCwd(event.target.value)}
          aria-invalid={directoryMismatch}
          onBrowse={handleSelectCwd}
        />
        {directoryMismatch && (
          <p role="alert" className="text-xs text-error-foreground">{t("请选择当前 WSL 发行版中的目录。")}</p>
        )}
      </ConnectionField>
      <ConnectionField label={t("启动命令")} description={t("连接成功后自动执行，支持多行命令。")}>
        <Textarea
          value={startupCommand}
          onChange={(event) => setStartupCommand(event.target.value)}
          rows={2}
          placeholder={t("输入命令，支持换行")}
          className="min-h-16 resize-y py-2 font-mono text-xs leading-5"
        />
        {hasStartupCommand && (
          <div className="flex items-center gap-2 pt-1">
            <Checkbox
              id={interactiveStartupId}
              checked={interactiveStartup}
              onCheckedChange={(checked) => setInteractiveStartup(checked === true)}
            />
            <Label htmlFor={interactiveStartupId} className="text-sm">
              {t("以交互式工具方式运行，终端退出后保留输出")}
            </Label>
          </div>
        )}
      </ConnectionField>
    </ConnectionFormLayout>
  );
}

/* ==================== SSH 表单 ==================== */
const SSH_AUTH_OPTIONS = [
  { value: "credential", label: "已存凭据" },
  { value: "password", label: "密码" },
  { value: "privateKey", label: "私钥" },
  { value: "prompt", label: "连接时输入" },
] as const;

type SshAuthMethod = (typeof SSH_AUTH_OPTIONS)[number]["value"];

type SshPrivateKeyDraft = {
  path: string;
  content: string;
  retainedContent?: string;
  passphrase: string;
};

function SshCredentialTrigger({ id, credential, savedCredential, unavailable }: {
  id: string;
  credential?: Credential;
  savedCredential?: Credential;
  unavailable: boolean;
}) {
  const { t } = useI18n();
  const { revealed, revealButton } = usePasswordReveal(id, Boolean(savedCredential), savedCredential);
  return (
    <div className="relative">
      <DropdownMenuTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          className="w-full min-w-0 justify-start gap-2 px-3 font-normal hover:bg-background/80 hover:text-foreground"
          aria-describedby={unavailable ? `${id}-error` : undefined}
          aria-label={revealed ? credential?.name : undefined}
        >
          <span className={cn("min-w-0 flex-1 truncate text-left", revealed && "invisible")}>
            {credential?.name ?? t("选择凭据")}
          </span>
          {credential && !revealed && (
            <span className="text-xs text-muted-foreground">{t(credential.type === "ssh-key" ? "私钥" : "密码")}</span>
          )}
          <ChevronDown aria-hidden="true" className={cn("text-muted-foreground", revealButton && "ml-8")} />
        </Button>
      </DropdownMenuTrigger>
      {revealed && (
        <Input
          aria-label={t("密码")}
          value={savedCredential?.password}
          readOnly
          autoComplete="off"
          spellCheck={false}
          className="absolute inset-y-0 left-0 w-[calc(100%-4.5rem)] border-transparent bg-transparent"
        />
      )}
      {revealButton && <div className="absolute right-9 top-1/2 flex -translate-y-1/2">{revealButton}</div>}
    </div>
  );
}

export function useSshAuthentication({ formId, initialConfig, onUsername, loginOnly = false }: {
  formId: string;
  initialConfig?: SSHConfig;
  onUsername?: (username: string) => void;
  loginOnly?: boolean;
}) {
  const { t } = useI18n();
  const [authMethodDraft, setAuthMethodDraft] = useState<SshAuthMethod>();
  const [selectedCredentialId, setSelectedCredentialId] = useState<string>();
  const [passwordDraft, setPasswordDraft] = useState<string>();
  const [keyDraft, setKeyDraft] = useState<SshPrivateKeyDraft>();

  const credentials = useCredentialsStore((state) => state.credentials);
  const openSettings = useSettingsDialogStore((state) => state.openSettings);
  const initialCredential = credentials.find((credential) => credential.id === initialConfig?.credentialId);
  // Session credentials store manually entered secrets for a single connection.
  const sessionCredential = initialCredential && isSessionCredential(initialCredential) ? initialCredential : undefined;
  const sessionPasswordCredential = sessionCredential?.type === "password" ? sessionCredential : undefined;
  const sessionKeyCredential = sessionCredential?.type === "ssh-key" ? sessionCredential : undefined;
  const initialReusableId = sessionCredential ? undefined : initialConfig?.credentialId;
  const selectedId = selectedCredentialId ?? initialReusableId;
  const sshCredentials = credentials.filter(isReusableCredential);
  const selectedCredential = sshCredentials.find((credential) => credential.id === selectedId);
  const { isVaultUnlocked, canRevealSavedPassword, savedCredential } = usePasswordAccess(
    initialReusableId, selectedCredential,
  );
  const initialPassword = sessionPasswordCredential && isVaultUnlocked
    ? sessionPasswordCredential.password
    : initialConfig?.authType === "password" ? initialConfig.password : undefined;
  const authMethod = authMethodDraft ?? getInitialAuthMethod();
  const hasSavedPassword = Boolean(sessionPasswordCredential || initialPassword);
  const password = passwordDraft ?? initialPassword ?? "";
  const isUnchangedPassword = password === initialPassword;
  const storedKey = initialCredential?.type === "ssh-key" ? initialCredential : undefined;
  const privateKey = keyDraft ?? {
    path: storedKey?.privateKeyPath ?? initialConfig?.privateKeyPath ?? "",
    content: "",
    retainedContent: storedKey?.privateKey ?? initialConfig?.privateKey,
    passphrase: (sessionKeyCredential
      ? sessionKeyCredential.privateKeyPassphrase
      : initialConfig?.privateKeyPassphrase) ?? "",
  };
  const typedKey = privateKey.content.trim() ? privateKey.content : undefined;
  const keyContent = typedKey ?? privateKey.retainedContent;
  const credentialUnavailable = Boolean(selectedId && !selectedCredential);
  const missingCredential = authMethod === "credential" && !selectedCredential
    && (!selectedId || selectedId !== initialReusableId);
  const keepOriginalPrivateKey = !keyDraft && (Boolean(sessionKeyCredential)
    || (initialConfig?.authType === "privateKey" && !initialConfig.credentialId));
  const missingKey = authMethod === "privateKey" && !keepOriginalPrivateKey
    && Boolean(privateKey.passphrase) && !privateKey.path && !keyContent
    && (Boolean(keyDraft) || Boolean(initialConfig?.credentialId));
  const canSubmit = !missingCredential && !missingKey && (!loginOnly || (
    (authMethod !== "privateKey" || Boolean(privateKey.path.trim() || keyContent))
    && (authMethod !== "credential" || isVaultUnlocked)
  ));

  function getInitialAuthMethod(): SshAuthMethod {
    if (sessionPasswordCredential) return "password";
    if (sessionKeyCredential) return "privateKey";
    if (initialReusableId) return "credential";
    if (initialConfig?.authType === "privateKey" &&
      (initialConfig.privateKeyPath || initialConfig.privateKey || initialConfig.privateKeyPassphrase)) {
      return "privateKey";
    }
    if (initialPassword || passwordDraft !== undefined) return "password";
    return isVaultUnlocked && sshCredentials.length > 0 ? "credential" : "password";
  }

  const selectCredential = (id: string) => {
    const credential = sshCredentials.find((item) => item.id === id);
    if (!credential) return;
    setSelectedCredentialId(id);
    if (credential.username) onUsername?.(credential.username);
  };

  const handleSelectKey = async () => {
    try {
      const selected = await selectPrivateKeyFile(t("选择私钥文件"));
      if (!selected || typeof selected !== "string") return;
      const retainedContent = IS_MOBILE ? await readTextFile(selected) : undefined;
      setKeyDraft({ ...privateKey, path: selected, content: "", retainedContent });
    } catch (err) {
      logger.error("FE/dialog/connection-forms/ssh", "选择私钥文件失败", { err });
    }
  };

  function getAuthentication(): Pick<SSHConfig, "authType" | "credentialId" | "password" | "privateKeyPath" | "privateKey" | "privateKeyPassphrase"> {
    if (initialConfig && (
      (authMethod === "credential" && selectedId && selectedId === initialReusableId)
      || (authMethod === "password" && sessionPasswordCredential && (passwordDraft === undefined || isUnchangedPassword))
      || (authMethod === "privateKey" && keepOriginalPrivateKey)
    )) {
      const { authType, credentialId, password, privateKeyPath, privateKey, privateKeyPassphrase } = initialConfig;
      return { authType, credentialId, password, privateKeyPath, privateKey, privateKeyPassphrase };
    }
    switch (authMethod) {
      case "credential":
        return { authType: selectedCredential?.type === "ssh-key" ? "privateKey" : "password", credentialId: selectedId };
      case "privateKey":
        if (!privateKey.path && !keyContent) return { authType: "password" };
        return {
          authType: "privateKey",
          credentialId: keyContent || privateKey.passphrase ? initialConfig?.credentialId : undefined,
          privateKeyPath: typedKey || (IS_MOBILE && keyContent) ? undefined : privateKey.path || undefined,
          privateKey: keyContent,
          privateKeyPassphrase: privateKey.passphrase || undefined,
        };
      case "password":
        return { authType: "password", credentialId: password ? initialConfig?.credentialId : undefined, password: password || undefined };
      case "prompt":
        return { authType: "password" };
    }
  }

  const options = loginOnly ? SSH_AUTH_OPTIONS.filter(({ value }) => value !== "prompt") : SSH_AUTH_OPTIONS;
  const fields = (
    <Tabs value={authMethod} onValueChange={(method) => setAuthMethodDraft(method as SshAuthMethod)} className="min-w-0">
      <TabsList aria-label={t("认证方式")} className="flex h-auto w-full flex-wrap items-stretch justify-start gap-x-4 gap-y-0.5 rounded-none border-b border-border/70 bg-transparent p-0">
        {options.map(({ value, label }) => (
          <TabsTrigger
            key={value}
            value={value}
            className="selection-inset [--selection-inset-x:-6px] min-h-9 max-w-full border-b-2 border-transparent px-0 py-1.5 text-ui hover:bg-list-hover hover:text-foreground pointer-coarse:min-h-11"
          >
            {t(label)}
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value="credential" className="mt-3 space-y-1.5">
        <Label htmlFor={`${formId}-credential`} className="block text-ui leading-5">{t("凭据")}</Label>
        <DropdownMenu>
          <SshCredentialTrigger
            id={`${formId}-credential`}
            credential={selectedCredential}
            savedCredential={savedCredential}
            unavailable={credentialUnavailable}
          />
          <DropdownMenuContent align="start" className="max-h-(--radix-dropdown-menu-content-available-height) w-(--radix-dropdown-menu-trigger-width) overflow-y-auto">
            <DropdownMenuRadioGroup value={selectedCredential?.id} onValueChange={selectCredential}>
              {sshCredentials.map((credential) => (
                <DropdownMenuRadioItem key={credential.id} value={credential.id} textValue={credential.name} className="gap-2 pr-2.5">
                  <span className="selection-label min-w-0 flex-1 truncate">{credential.name}</span>
                  <span className="text-xs text-muted-foreground">{t(credential.type === "ssh-key" ? "私钥" : "密码")}</span>
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
            {sshCredentials.length > 0 && <DropdownMenuSeparator />}
            <DropdownMenuItem onSelect={() => openSettings("credentials")}>
              <Settings className="mr-2 h-4 w-4" />
              {t("凭据管理")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {credentialUnavailable && (
          <p id={`${formId}-credential-error`} className="text-xs text-error-foreground" role="alert">
            {t("所选凭据不可用，请重新选择。")}
          </p>
        )}
      </TabsContent>
      <TabsContent value="password" className="mt-3 space-y-1.5">
        <Label htmlFor={`${formId}-password`} className="block text-ui leading-5">{t("密码")}</Label>
        <PasswordInput
          id={`${formId}-password`}
          value={password}
          autoFocus={loginOnly}
          onChange={(event) => setPasswordDraft(event.target.value)}
          allowReveal={!hasSavedPassword || canRevealSavedPassword}
        />
        {loginOnly && <p className="text-xs text-muted-foreground">{t("留空可尝试无密码连接。")}</p>}
      </TabsContent>
      <TabsContent value="privateKey" className="mt-3 space-y-1.5">
        <Label htmlFor={`${formId}-key-path`} className="block text-ui leading-5">{t("私钥路径")}</Label>
        <PathInput
          id={`${formId}-key-path`}
          value={privateKey.path}
          placeholder={t(keyContent ? "已填写私钥内容" : "选择或输入私钥路径")}
          onChange={(event) => setKeyDraft({ ...privateKey, path: event.target.value, content: "", retainedContent: undefined })}
          onBrowse={handleSelectKey}
        />
        <details className="text-sm">
          <summary className="w-fit cursor-pointer rounded-sm py-1 text-ui text-muted-foreground hover:text-foreground focus-visible:outline-focus focus-visible:outline-ring">
            {t("私钥内容和口令")}
          </summary>
          <div className="mt-2 grid gap-2">
            <Label htmlFor={`${formId}-key-content`} className="text-ui leading-5">{t("私钥内容")}</Label>
            <Textarea
              id={`${formId}-key-content`}
              value={privateKey.content}
              placeholder={privateKey.retainedContent ? t("留空以保留已保存的私钥") : undefined}
              onChange={(event) => setKeyDraft({ ...privateKey, content: event.target.value })}
              rows={3}
              spellCheck={false}
              className="font-mono text-xs"
            />
            <Label htmlFor={`${formId}-key-passphrase`} className="text-ui leading-5">{t("私钥口令")}</Label>
            <Input
              id={`${formId}-key-passphrase`}
              type="password"
              value={privateKey.passphrase}
              onChange={(event) => setKeyDraft({ ...privateKey, passphrase: event.target.value })}
              autoComplete="off"
            />
          </div>
        </details>
        {missingKey && <p className="text-xs text-error-foreground" role="alert">{t("请填写私钥路径或私钥内容。")}</p>}
      </TabsContent>
      {!loginOnly && (
        <TabsContent value="prompt" className="mt-3">
          <p className="text-sm text-muted-foreground">{t("连接时可选择已存凭据、密码或私钥。")}</p>
        </TabsContent>
      )}
    </Tabs>
  );
  return { fields, canSubmit, getAuthentication, credentialUsername: authMethod === "credential" ? selectedCredential?.username : undefined };
}

export function SshForm({ initialConfig, profileId, onSubmit, submitLabel }: {
  profileId?: string;
  initialConfig?: SSHConfig;
  onSubmit: (config: SSHConfig) => void;
  submitLabel: SubmitLabel;
}) {
  const { t } = useI18n();
  const formId = useId();
  const [host, setHost] = useState(initialConfig?.host ?? "");
  const [port, setPort] = useState(initialConfig?.port?.toString() || "22");
  const [username, setUsername] = useState(initialConfig?.username ?? "");
  const [nickname, setNickname] = useState(initialConfig?.nickname ?? "");
  const [startupCommand, setStartupCommand] = useState(initialConfig?.startupCommand ?? "");
  const [proxyId, setProxyId] = useState(initialConfig?.proxyId);
  const [creatingProxy, setCreatingProxy] = useState(false);
  const proxies = useSshProfilesStore((state) => state.proxies);
  const nodes = useSshProfilesStore((state) => state.nodes);
  const proxy = proxies.find((p) => p.id === proxyId);
  const credentialReady = useCredentialsStore((state) => proxy?.kind === "jump" || !proxy?.credentialId
    || isProxyCredential(state.getCredential(proxy.credentialId), state.status === "unlocked"));
  const proxyError = useCredentialsStore((state) => proxy && proxy.kind !== "jump" && proxy.credentialId
    ? proxyCredentialError(proxy.kind, state.getCredential(proxy.credentialId)) : undefined);
  const jump = proxy?.kind === "jump" ? directJump(nodes.find((node) => node.id === proxy.profileId)) : undefined;
  const { fields, canSubmit: authReady, getAuthentication } = useSshAuthentication({
    formId, initialConfig, onUsername: setUsername,
  });
  const parsedPort = Number(port);
  const jumpReady = proxy?.kind !== "jump" || (jump && proxy.profileId !== profileId
    && (jump.host.toLowerCase() !== host.trim().toLowerCase() || jump.port !== parsedPort));
  const proxyReady = proxyId === undefined || (isSshProxy(proxy) && jumpReady && credentialReady && !proxyError);
  const canSubmit = Boolean(host && username && proxyReady) && isNetworkPort(parsedPort) && authReady;

  const handleSubmit = () => {
    if (!canSubmit) return;
    onSubmit({
      ...getAuthentication(),
      proxyId,
      host,
      port: parsedPort,
      username,
      nickname: nickname || undefined,
      startupCommand: startupCommand.trim() ? startupCommand : undefined,
      keepAlive: parsedPort === 2222 ? undefined : true,
      keepAliveInterval: parsedPort === 2222 ? undefined : 60,
      readyTimeout: 30000,
    });
  };

  return (
    <ConnectionFormLayout onSubmit={handleSubmit} submitLabel={submitLabel} disabled={!canSubmit}>
      <NetworkAddressFields
        id={formId}
        host={host}
        port={port}
        nickname={nickname}
        onHostChange={setHost}
        onPortChange={setPort}
        onNicknameChange={setNickname}
      />
      <AuthenticationSection id={`${formId}-auth`}>
        <ConnectionField label={t("用户名")} htmlFor={`${formId}-username`} required>
          <Input id={`${formId}-username`} value={username} onChange={(e) => setUsername(e.target.value)} required />
        </ConnectionField>
        {fields}
      </AuthenticationSection>
      <ConnectionField label={t("SSH 代理")} htmlFor={formId + "-proxy"}>
        <div className="flex min-w-0 gap-2">
          <Select value={proxyId === undefined ? "direct" : "id:" + proxyId}
            onValueChange={(value) => setProxyId(value === "direct" ? undefined : value.slice(3))}>
            <SelectTrigger id={formId + "-proxy"} className="min-w-0 flex-1">
              <SelectValue>{proxyId === undefined ? t("直连") : proxy?.name ?? t("代理不可用")}</SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="direct">{t("直连")}</SelectItem>
              {proxies.map((p) => <SelectItem key={p.id} value={"id:" + p.id}>
                {p.name} · {p.kind === "jump" ? t("SSH 跳板机") : p.kind === "http" ? "HTTP CONNECT" : "SOCKS5"}
              </SelectItem>)}
            </SelectContent>
          </Select>
          <Button type="button" variant="outline" onClick={() => setCreatingProxy(true)}>{t("新建代理")}</Button>
        </div>
        {!proxyReady && <p role="alert" className="text-xs text-error-foreground">
          {proxyError ? sshProxyFailure(proxyError)?.summary : t(credentialReady ? "SSH 代理配置无效，请检查代理或跳板机。" : "代理凭据不可用，请检查凭据并解锁保险库。")}
        </p>}
        {creatingProxy && <ProxyEditor onClose={() => setCreatingProxy(false)} onSave={(id) => {
          setProxyId(id);
          setCreatingProxy(false);
        }} />}
      </ConnectionField>
      <ConnectionField label={t("启动命令")} htmlFor={`${formId}-startup-command`} description={t("连接成功后自动执行，支持多行命令。")}>
        <Textarea
          id={`${formId}-startup-command`}
          value={startupCommand}
          onChange={(event) => setStartupCommand(event.target.value)}
          placeholder={t("输入命令，支持换行")}
          rows={2}
          className="min-h-16 resize-y py-2 font-mono text-xs leading-5"
        />
      </ConnectionField>
    </ConnectionFormLayout>
  );
}

/* ==================== RDP 表单 ==================== */
export function RdpFields({
  username, domain, onUsernameChange, onDomainChange, auth, initialAuth, onAuthChange, ...address
}: NetworkAddressProps & RemotePasswordProps & {
  username: string;
  domain: string;
  onUsernameChange: (value: string) => void;
  onDomainChange: (value: string) => void;
}) {
  const { t } = useI18n();
  return (
    <>
      <NetworkAddressFields {...address} />
      <AuthenticationSection id={`${address.id}-auth`}>
        <div className="connection-pair gap-3">
          <ConnectionField label={t("用户名")} htmlFor={`${address.id}-username`} required>
            <Input id={`${address.id}-username`} value={username} onChange={(e) => onUsernameChange(e.target.value)} required />
          </ConnectionField>
          <ConnectionField label={t("域")} htmlFor={`${address.id}-domain`}>
            <Input id={`${address.id}-domain`} value={domain} onChange={(e) => onDomainChange(e.target.value)} />
          </ConnectionField>
        </div>
        <ConnectionField label={t("密码")} htmlFor={`${address.id}-password`}>
          <RemoteCredentialInput
            id={`${address.id}-password`}
            auth={auth}
            initialAuth={initialAuth}
            onAuthChange={onAuthChange}
            onUsernameChange={onUsernameChange}
            placeholder={t("输入密码")}
          />
        </ConnectionField>
      </AuthenticationSection>
      <p className="text-xs leading-5 text-muted-foreground">
        {t("连接后，可右键点击会话标签，选择“适应窗口大小”来调整远程桌面分辨率。")}
      </p>
    </>
  );
}

export function RdpForm({ onSubmit, submitLabel }: { onSubmit: (config: RDPConfig) => void; submitLabel: SubmitLabel }) {
  const formId = useId();
  const configuredRdpBackend = useSettingsStore((state) => state.rdpBackend);
  const fixedBackend = resolveRdpBackend(configuredRdpBackend);

  const [host, setHost] = useState("");
  const [port, setPort] = useState("3389");
  const [username, setUsername] = useState("");
  const [auth, setAuth] = useState<RemotePassword>({});
  const [domain, setDomain] = useState("");
  const [nickname, setNickname] = useState("");

  const parsedPort = Number(port);
  const canSubmit = canSubmitConnectionForm({ type: "rdp", host, port: parsedPort, username });
  const handleSubmit = () => {
    if (!canSubmit) return;
    onSubmit({
      host,
      port: parsedPort,
      username,
      ...remotePasswordConfig(auth),
      domain: domain || undefined,
      nickname: nickname || undefined,
      backend: fixedBackend,
    });
  };

  return (
    <ConnectionFormLayout onSubmit={handleSubmit} submitLabel={submitLabel} disabled={!canSubmit}>
      <RdpFields
        id={formId}
        host={host}
        port={port}
        nickname={nickname}
        onHostChange={setHost}
        onPortChange={setPort}
        onNicknameChange={setNickname}
        username={username}
        domain={domain}
        onUsernameChange={setUsername}
        onDomainChange={setDomain}
        auth={auth}
        onAuthChange={setAuth}
      />
    </ConnectionFormLayout>
  );
}

/* ==================== VNC 表单 ==================== */
export function VncFields({
  quality, viewOnly, onQualityChange, onViewOnlyChange, auth, initialAuth, onAuthChange, ...address
}: NetworkAddressProps & RemotePasswordProps & {
  quality: number;
  viewOnly: boolean;
  onQualityChange: (value: number) => void;
  onViewOnlyChange: (value: boolean) => void;
}) {
  const { t } = useI18n();
  return (
    <>
      <NetworkAddressFields {...address} />
      <AuthenticationSection id={`${address.id}-auth`}>
        <ConnectionField label={t("密码")} htmlFor={`${address.id}-password`}>
          <RemoteCredentialInput
            id={`${address.id}-password`}
            auth={auth}
            initialAuth={initialAuth}
            onAuthChange={onAuthChange}
            placeholder={t("无密码时留空")}
          />
        </ConnectionField>
      </AuthenticationSection>
      <Separator className="bg-(--connection-divider)" />
      <ConnectionField label={t("渲染质量")}>
        <div className="flex items-center gap-4">
          <Slider min={10} max={100} step={10} value={[quality]} onValueChange={(val) => onQualityChange(val[0])} className="flex-1" />
          <span className="w-10 text-right font-mono text-xs text-muted-foreground">{quality}%</span>
        </div>
      </ConnectionField>
      <ConnectionField label={t("仅查看")} htmlFor={`${address.id}-view-only`} description={t("连接后不发送鼠标与键盘输入")}>
        <div className="flex items-center gap-3">
          <Checkbox
            id={`${address.id}-view-only`}
            checked={viewOnly}
            onCheckedChange={(checked) => onViewOnlyChange(checked === true)}
          />
          <Label htmlFor={`${address.id}-view-only`} className="text-sm text-muted-foreground">
            {t("只读模式")}
          </Label>
        </div>
      </ConnectionField>
    </>
  );
}

export function VncForm({ onSubmit, submitLabel }: { onSubmit: (config: VNCConfig) => void; submitLabel: SubmitLabel }) {
  const formId = useId();
  const [host, setHost] = useState("");
  const [port, setPort] = useState("5900");
  const [auth, setAuth] = useState<RemotePassword>({});
  const [nickname, setNickname] = useState("");
  const [quality, setQuality] = useState(30);
  const [viewOnly, setViewOnly] = useState(false);

  const parsedPort = Number(port);
  const canSubmit = canSubmitConnectionForm({ type: "vnc", host, port: parsedPort });
  const handleSubmit = () => {
    if (!canSubmit) return;
    onSubmit({
      host,
      port: parsedPort,
      ...remotePasswordConfig(auth),
      nickname: nickname || undefined,
      shared: true,
      viewOnly,
      allowJpeg: true,
      quality,
    });
  };

  return (
    <ConnectionFormLayout onSubmit={handleSubmit} submitLabel={submitLabel} disabled={!canSubmit}>
      <VncFields
        id={formId}
        host={host}
        port={port}
        nickname={nickname}
        onHostChange={setHost}
        onPortChange={setPort}
        onNicknameChange={setNickname}
        quality={quality}
        viewOnly={viewOnly}
        onQualityChange={setQuality}
        onViewOnlyChange={setViewOnly}
        auth={auth}
        onAuthChange={setAuth}
      />
    </ConnectionFormLayout>
  );
}

/* ==================== Serial 表单 ==================== */
const DEFAULT_SERIAL_CONFIG: SerialConfig = {
  port: "",
  baudRate: 115200,
  dataBits: 8,
  parity: "None",
  stopBits: 1,
  flowControl: "None",
  nickname: "",
};

export function withDefaultSerialPort(config: SerialConfig, firstPort?: string): SerialConfig {
  return config.port || !firstPort ? config : { ...config, port: firstPort };
}

export function SerialFields({
  config, onChange, availablePorts, portState, onRefresh,
}: {
  config: SerialConfig;
  onChange: (config: SerialConfig) => void;
  availablePorts: string[];
  portState: LoadState;
  onRefresh: () => void;
}) {
  const { t } = useI18n();
  const id = useId();

  return (
    <>
      <ConnectionField label={t("端口")} htmlFor={`${id}-port`} required>
        <div className="flex gap-2">
          <Input id={`${id}-port`}
            list={`${id}-ports-list`}
            value={config.port}
            onChange={(e) => onChange({ ...config, port: e.target.value })}
            placeholder={portState === "loading" ? t("加载中...") : t("选择或输入串口")}
          />
          <datalist id={`${id}-ports-list`}>
            {availablePorts.map((p) => <option key={p} value={p} />)}
            {config.port && !availablePorts.includes(config.port) && <option value={config.port} />}
          </datalist>
          <HoverTooltip content={t("刷新端口列表")}>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="shrink-0"
              onClick={(e) => { e.preventDefault(); e.stopPropagation(); onRefresh(); }}
              aria-busy={portState === "loading"}
              aria-label={portState === "loading" ? t("加载中...") : t("刷新端口列表")}
            >
              <RotateCw strokeWidth={1.7} className={portState === "loading" ? "animate-spin" : undefined} />
            </Button>
          </HoverTooltip>
        </div>
        {portState !== "loading" && <ListFeedback source="serial" state={portState} empty={!availablePorts.length} />}
      </ConnectionField>
      <ConnectionField label={t("名称")} htmlFor={`${id}-nickname`} description={t("留空时使用串口名称")}>
        <Input id={`${id}-nickname`} value={config.nickname || ""} onChange={(e) => onChange({ ...config, nickname: e.target.value })} />
      </ConnectionField>
      <div className="connection-pair gap-3">
        <ConnectionField label={t("波特率")} htmlFor={`${id}-baud-rate`}>
          <Select value={config.baudRate.toString()} onValueChange={(val) => onChange({ ...config, baudRate: parseInt(val, 10) })}>
            <SelectTrigger id={`${id}-baud-rate`}><SelectValue /></SelectTrigger>
            <SelectContent>
              {[9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600].map(r => (
                <SelectItem key={r} value={r.toString()}>{r}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </ConnectionField>
        <ConnectionField label={t("数据位")} htmlFor={`${id}-data-bits`}>
          <Select value={config.dataBits.toString()} onValueChange={(val) => onChange({ ...config, dataBits: parseInt(val, 10) })}>
            <SelectTrigger id={`${id}-data-bits`}><SelectValue /></SelectTrigger>
            <SelectContent>
              {[5, 6, 7, 8].map(r => <SelectItem key={r} value={r.toString()}>{r}</SelectItem>)}
            </SelectContent>
          </Select>
        </ConnectionField>
        <ConnectionField label={t("停止位")} htmlFor={`${id}-stop-bits`}>
          <Select value={config.stopBits.toString()} onValueChange={(val) => onChange({ ...config, stopBits: parseInt(val, 10) })}>
            <SelectTrigger id={`${id}-stop-bits`}><SelectValue /></SelectTrigger>
            <SelectContent>
              {[1, 2].map(r => <SelectItem key={r} value={r.toString()}>{r}</SelectItem>)}
            </SelectContent>
          </Select>
        </ConnectionField>
        <ConnectionField label={t("校验位")} htmlFor={`${id}-parity`}>
          <Select value={config.parity} onValueChange={(val) => onChange({ ...config, parity: val as SerialConfig["parity"] })}>
            <SelectTrigger id={`${id}-parity`}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="None">None</SelectItem>
              <SelectItem value="Odd">Odd</SelectItem>
              <SelectItem value="Even">Even</SelectItem>
            </SelectContent>
          </Select>
        </ConnectionField>
      </div>
      <ConnectionField label={t("流控")} htmlFor={`${id}-flow-control`}>
        <Select value={config.flowControl} onValueChange={(val) => onChange({ ...config, flowControl: val as SerialConfig["flowControl"] })}>
          <SelectTrigger id={`${id}-flow-control`}><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="None">None</SelectItem>
            <SelectItem value="Software">Software(XON/XOFF)</SelectItem>
            <SelectItem value="Hardware">Hardware(RTS/CTS)</SelectItem>
          </SelectContent>
        </Select>
      </ConnectionField>
    </>
  );
}

export function SerialForm({ onSubmit, submitLabel }: { onSubmit: (config: SerialConfig) => void; submitLabel: SubmitLabel }) {
  const [config, setConfig] = useState<SerialConfig>(DEFAULT_SERIAL_CONFIG);
  const [availablePorts, setAvailablePorts] = useState<string[]>([]);
  const [portState, setPortState] = useState<LoadState>("loading");

  useEffect(() => {
    loadPorts();
  }, []);

  const loadPorts = async () => {
    setPortState("loading");
    try {
      const ports = await invokeTauri<string[]>("list_serial_ports", {}, { scope: "FE/dialog/connection-forms/serial" });
      setAvailablePorts(ports || []);
      setConfig(current => withDefaultSerialPort(current, ports?.[0]));
      setPortState("ready");
    } catch (e) {
      logger.error("FE/dialog/connection-forms/serial", "获取串口列表失败", e);
      setPortState("error");
    }
  };

  const canSubmit = canSubmitConnectionForm({ type: "serial", port: config.port });
  const handleSubmit = () => {
    if (!canSubmit) return;
    onSubmit({ ...config, nickname: config.nickname || config.port });
  };

  return (
    <ConnectionFormLayout onSubmit={handleSubmit} submitLabel={submitLabel} disabled={!canSubmit}>
      <SerialFields
        config={config}
        onChange={setConfig}
        availablePorts={availablePorts}
        portState={portState}
        onRefresh={loadPorts}
      />
    </ConnectionFormLayout>
  );
}

/* ==================== Telnet 表单 ==================== */
export function TelnetForm({ onSubmit, submitLabel }: { onSubmit: (config: TelnetConfig) => void; submitLabel: SubmitLabel }) {
  const formId = useId();
  const [host, setHost] = useState("");
  const [port, setPort] = useState("23");
  const [nickname, setNickname] = useState("");

  const parsedPort = Number(port);
  const canSubmit = canSubmitConnectionForm({ type: "telnet", host, port: parsedPort });
  const handleSubmit = () => {
    if (!canSubmit) return;
    onSubmit({
      host,
      port: parsedPort,
      nickname: nickname || undefined,
    });
  };

  return (
    <ConnectionFormLayout onSubmit={handleSubmit} submitLabel={submitLabel} disabled={!canSubmit}>
      <NetworkAddressFields
        id={formId}
        host={host}
        port={port}
        nickname={nickname}
        onHostChange={setHost}
        onPortChange={setPort}
        onNicknameChange={setNickname}
      />
    </ConnectionFormLayout>
  );
}
