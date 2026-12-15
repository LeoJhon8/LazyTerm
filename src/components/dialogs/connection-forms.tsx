import { HoverTooltip } from "@/components/ui/tooltip";
/**
 * 连接配置表单组件 — 供新建、临时连接和编辑弹窗共享
 * 包含本地终端、SSH、RDP、VNC、串口和 Telnet 表单
 */
import { useState, useEffect, useId, useLayoutEffect, useRef, type ComponentProps, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { Check, ChevronDown, Eye, EyeOff, KeyRound, PencilLine, Settings } from "lucide-react";
import { invokeTauri } from "@/services/tauri";
import { logger } from "@/lib/logger";
import { isNetworkPort, NETWORK_PORT_RANGE } from "@/lib/network-port";
import { isReusableCredential, isSessionCredential } from "@/lib/credential-vault";
import { cn } from "@/lib/utils";
import { useI18n } from "@/i18n";
import { useCredentialsStore } from "@/store/credentials";
import { useSettingsStore } from "@/store/settings";
import { useSettingsDialogStore } from "@/store/settings-dialog";
import { resolveRdpBackend } from "@/lib/rdp-backend";
import {
  getAvailableShells,
  getLocalTerminalDirectory,
  getWslShellDistribution,
  isWslShell,
  parseWslNetworkPath,
  type LocalTerminalDirectory,
} from "@/services/shellService";
import type { Credential, CredentialType } from "@/types/credential";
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
        "text-left text-[13px] leading-5",
        stacked ? "text-muted-foreground" : "sm:pt-2.5 sm:text-right",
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

export function NetworkPortInput({ id, value, onChange }: {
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
      {invalid && <p id={`${id}-error`} className="text-xs text-destructive">{t("端口必须是 1 到 65535 之间的整数")}</p>}
    </>
  );
}

function NetworkAddressFields({ id, host, port, nickname, onHostChange, onPortChange, onNicknameChange }: {
  id: string;
  host: string;
  port: string;
  nickname: string;
  onHostChange: (value: string) => void;
  onPortChange: (value: string) => void;
  onNicknameChange: (value: string) => void;
}) {
  const { t } = useI18n();

  return (
    <>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(6rem,24%)] gap-3">
        <ConnectionField label={t("主机地址")} htmlFor={`${id}-host`} required>
          <Input id={`${id}-host`} value={host} onChange={(event) => onHostChange(event.target.value)} required />
        </ConnectionField>
        <ConnectionField label={t("端口")} htmlFor={`${id}-port`} required>
          <NetworkPortInput id={`${id}-port`} value={port} onChange={onPortChange} />
        </ConnectionField>
      </div>
      <ConnectionField label={t("名称")} htmlFor={`${id}-nickname`}>
        <Input
          id={`${id}-nickname`}
          value={nickname}
          onChange={(event) => onNicknameChange(event.target.value)}
          placeholder={t("留空时使用主机地址")}
        />
      </ConnectionField>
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
    <section aria-labelledby={id} className="grid min-w-0 gap-3 border-t border-border/70 pt-3">
      <h3 id={id} className="text-sm font-semibold leading-5">{t("身份认证")}</h3>
      {children}
    </section>
  );
}

function PasswordInput({
  id,
  value,
  onChange,
  placeholder,
  autoFocus,
  readOnly = false,
  allowReveal = true,
  joined = false,
}: {
  id?: string;
  value: string;
  onChange?: React.ChangeEventHandler<HTMLInputElement>;
  placeholder?: string;
  autoFocus?: boolean;
  readOnly?: boolean;
  allowReveal?: boolean;
  joined?: boolean;
}) {
  const { t } = useI18n();
  const [visible, setVisible] = useState(false);
  if (visible && !allowReveal) setVisible(false);

  const revealed = allowReveal && visible;
  const Icon = revealed ? EyeOff : Eye;
  const label = revealed ? t("隐藏密码") : t("显示密码");

  return (
    <div className={cn("relative", joined && "h-full min-w-0 flex-1")}>
      <Input
        id={id}
        type={revealed ? "text" : "password"}
        value={readOnly && !revealed ? "" : value}
        onChange={onChange}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        autoFocus={autoFocus}
        readOnly={readOnly}
        className={cn(
          "password-input-native-reveal-hidden",
          joined && "h-full border-0 bg-transparent focus-visible:ring-0",
          joined && !allowReveal && "placeholder:font-medium placeholder:text-foreground",
          allowReveal && "pr-10",
        )}
      />
      {allowReveal && (
        <HoverTooltip content={label}>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="absolute right-1 top-1/2 h-8 w-8 -translate-y-1/2"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => setVisible((current) => !current)}
            aria-label={label}
            aria-controls={id}
          >
            <Icon className="h-4 w-4" />
          </Button>
        </HoverTooltip>
      )}
    </div>
  );
}

export function CredentialDropdownInput({
  id,
  inputType = "text",
  value,
  selectedCredentialId,
  credentialTypes,
  placeholder,
  autoFocus,
  onManualChange,
  onCredentialChange,
}: {
  id?: string;
  inputType?: "text" | "password";
  value: string;
  selectedCredentialId?: string;
  credentialTypes: CredentialType[];
  placeholder?: string;
  autoFocus?: boolean;
  onManualChange: (value: string) => void;
  onCredentialChange: (credential: Credential | null) => void;
}) {
  const { t } = useI18n();
  const credentials = useCredentialsStore((state) => state.credentials);
  const openSettings = useSettingsDialogStore((state) => state.openSettings);
  const filteredCredentials = credentials.filter(
    (credential) => isReusableCredential(credential) && credentialTypes.includes(credential.type),
  );
  const selectedCredential = selectedCredentialId
    ? credentials.find((credential) => credential.id === selectedCredentialId && credentialTypes.includes(credential.type))
    : undefined;
  const displayPlaceholder = selectedCredential
    ? t("已选凭据 {name}", { name: selectedCredential.name })
    : placeholder;

  const handleInputChange: React.ChangeEventHandler<HTMLInputElement> = (event) => {
    if (selectedCredentialId) onCredentialChange(null);
    onManualChange(event.target.value);
  };

  const input = inputType === "password"
    ? (
      <PasswordInput
        id={id}
        value={selectedCredential ? "" : value}
        onChange={handleInputChange}
        placeholder={displayPlaceholder}
        autoFocus={autoFocus}
      />
    )
    : (
      <Input
        id={id}
        value={selectedCredential ? "" : value}
        onChange={handleInputChange}
        placeholder={displayPlaceholder}
        autoFocus={autoFocus}
        className="flex-1"
      />
    );

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="min-w-32 flex-1">{input}</div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="outline" className="shrink-0">
            {t("选择凭据")}
            <ChevronDown className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="max-h-[var(--radix-dropdown-menu-content-available-height)] w-56 overflow-y-auto">
          <DropdownMenuItem onSelect={() => onCredentialChange(null)}>
            {t("手动输入")}
          </DropdownMenuItem>
          {filteredCredentials.length > 0 && <DropdownMenuSeparator />}
          {filteredCredentials.map((credential) => (
            <DropdownMenuItem key={credential.id} onSelect={() => onCredentialChange(credential)}>
              <KeyRound className="mr-2 h-4 w-4" />
              <span className="truncate">{credential.name}</span>
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => openSettings("credentials")}>
            <Settings className="mr-2 h-4 w-4" />
            {t("凭据管理")}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

function RemoteCredentialInput({
  id,
  value,
  selectedCredentialId,
  placeholder,
  showUsername = false,
  onManualChange,
  onCredentialChange,
}: {
  id: string;
  value: string;
  selectedCredentialId?: string;
  placeholder: string;
  showUsername?: boolean;
  onManualChange: (value: string) => void;
  onCredentialChange: (credential: Credential | null) => void;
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
    (credential) => credential.type === "password" && credential.id === selectedCredentialId,
  );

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
      className="flex h-10 min-w-0 items-center rounded-md border border-input bg-background/65 transition-colors focus-within:border-primary/70 focus-within:ring-2 focus-within:ring-ring"
    >
      <PasswordInput
        id={id}
        value={selectedCredential ? "" : value}
        placeholder={selectedCredential?.name ?? placeholder}
        onChange={(event) => onManualChange(event.target.value)}
        allowReveal={!selectedCredential}
        joined
      />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 shrink-0 gap-1.5 rounded-none border-0 border-l border-border/70 px-2.5 text-muted-foreground hover:bg-transparent hover:text-foreground data-[state=open]:text-primary [&_svg]:size-3.5"
            aria-label={selectedCredential ? t("更换凭据") : t("选择凭据")}
          >
            <KeyRound aria-hidden="true" />
            {selectedCredential ? t("更换") : t("选择凭据")}
            <ChevronDown aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="max-h-(--radix-dropdown-menu-content-available-height) w-56 min-w-0 max-w-(--radix-dropdown-menu-content-available-width) overflow-y-auto"
          style={menuWidth ? { width: menuWidth } : undefined}
        >
          <DropdownMenuItem className="gap-2 py-1.5" onSelect={() => onCredentialChange(null)}>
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
                    className="gap-2 rounded-md px-2.5 data-[state=checked]:bg-primary/10 [&>span:first-child]:hidden"
                    onSelect={() => onCredentialChange(credential)}
                  >
                    <KeyRound className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{credential.name}</span>
                      {showUsername && credential.username && (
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
        setShell((current) => current || shells[0]?.path || "");
      })
      .catch((error) => {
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
    if (!shell || import.meta.env.MODE === "demo") return;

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
      <ShellPicker shells={shellOptions} value={shell} onChange={handleShellChange} showLabel />
      <LocalAdminOption checked={admin} onCheckedChange={setAdmin} />
      <ConnectionField label={t("名称")} description={t("留空时使用 Shell 名称")}>
        <Input value={nickname} onChange={(event) => setNickname(event.target.value)} />
      </ConnectionField>
      <ConnectionField label={t("工作目录")} description={isWsl ? t("可填写 Linux 路径，例如 /home/user/project。") : undefined}>
        <div className="flex gap-2">
          <Input
            value={cwdValue}
            onChange={(event) => setCwd(event.target.value)}
            aria-invalid={directoryMismatch}
            className="flex-1"
          />
          <Button type="button" variant="outline" size="sm" onClick={handleSelectCwd}>
            {t("浏览")}
          </Button>
        </div>
        {directoryMismatch && (
          <p role="alert" className="text-xs text-destructive">{t("请选择当前 WSL 发行版中的目录。")}</p>
        )}
      </ConnectionField>
      <ConnectionField label={t("启动命令")} description={t("连接成功后自动执行，支持多行命令。")}>
        <Textarea
          value={startupCommand}
          onChange={(event) => setStartupCommand(event.target.value)}
          rows={2}
          placeholder={t("输入命令，支持换行")}
          className="min-h-16 resize-y py-2"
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

export function SshForm({ initialConfig, onSubmit, submitLabel }: {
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
  const [authMethodDraft, setAuthMethodDraft] = useState<SshAuthMethod>();
  const [selectedCredentialId, setSelectedCredentialId] = useState<string>();
  const [passwordDraft, setPasswordDraft] = useState<string>();
  const [keyDraft, setKeyDraft] = useState<SshPrivateKeyDraft>();

  const credentials = useCredentialsStore((state) => state.credentials);
  const isVaultUnlocked = useCredentialsStore((state) => state.status === "unlocked");
  const allowSavedPasswordReveal = useSettingsStore((state) => state.allowSavedSshPasswordReveal === true);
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
  const authMethod = authMethodDraft ?? getInitialAuthMethod();

  const initialPassword = sessionPasswordCredential && isVaultUnlocked
    ? sessionPasswordCredential.password
    : initialConfig?.authType === "password" ? initialConfig.password : undefined;
  const hasSavedPassword = Boolean(sessionPasswordCredential || initialPassword);
  const password = passwordDraft ?? initialPassword ?? "";
  const isUnchangedPassword = password === initialPassword;
  const canRevealSavedPassword = allowSavedPasswordReveal && isVaultUnlocked;
  const savedCredentialPassword = canRevealSavedPassword
    && initialCredential?.type === "password"
    && selectedCredential === initialCredential
    ? initialCredential.password
    : undefined;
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
  const parsedPort = Number(port);
  const canSubmit = Boolean(host && username) && isNetworkPort(parsedPort) && !missingCredential && !missingKey;

  function getInitialAuthMethod(): SshAuthMethod {
    if (sessionPasswordCredential) return "password";
    if (sessionKeyCredential) return "privateKey";
    if (initialReusableId) return "credential";
    if (initialConfig?.authType === "privateKey") return "privateKey";
    return initialConfig?.password ? "password" : "prompt";
  }

  const selectCredential = (id: string) => {
    const credential = sshCredentials.find((item) => item.id === id);
    if (!credential) return;
    setSelectedCredentialId(id);
    if (credential.username) setUsername(credential.username);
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

  const handleSubmit = () => {
    if (!canSubmit) return;
    onSubmit({
      ...getAuthentication(),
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
        <Tabs value={authMethod} onValueChange={(method) => setAuthMethodDraft(method as SshAuthMethod)} className="min-w-0">
          <TabsList aria-label={t("认证方式")} className="flex h-auto w-full flex-wrap items-stretch justify-start gap-x-4 gap-y-0.5 rounded-none border-b border-border/70 bg-transparent p-0">
            {SSH_AUTH_OPTIONS.map(({ value, label }) => (
              <TabsTrigger
                key={value}
                value={value}
                className="min-h-9 max-w-full rounded-none border-b-2 border-transparent px-0 py-1.5 text-[13px] hover:text-foreground data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none pointer-coarse:min-h-11"
              >
                {t(label)}
              </TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value="credential" className="mt-3 space-y-1.5">
            <Label htmlFor={`${formId}-credential`} className="text-[13px] text-muted-foreground">{t("凭据")}</Label>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  id={`${formId}-credential`}
                  type="button"
                  variant="outline"
                  className="w-full min-w-0 justify-start gap-2 px-3 font-normal hover:bg-background/80 hover:text-foreground"
                  aria-describedby={credentialUnavailable ? `${formId}-credential-error` : undefined}
                >
                  <span className="min-w-0 flex-1 truncate text-left">{selectedCredential?.name ?? t("选择凭据")}</span>
                  {selectedCredential && (
                    <span className="text-xs text-muted-foreground">{t(selectedCredential.type === "ssh-key" ? "私钥" : "密码")}</span>
                  )}
                  <ChevronDown aria-hidden="true" className="text-muted-foreground" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="max-h-(--radix-dropdown-menu-content-available-height) w-(--radix-dropdown-menu-trigger-width) overflow-y-auto">
                <DropdownMenuRadioGroup value={selectedCredential?.id} onValueChange={selectCredential}>
                  {sshCredentials.map((credential) => (
                    <DropdownMenuRadioItem key={credential.id} value={credential.id} textValue={credential.name} className="gap-2 pr-2.5">
                      <span className="min-w-0 flex-1 truncate">{credential.name}</span>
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
              <p id={`${formId}-credential-error`} className="text-xs text-destructive" role="alert">
                {t("所选凭据不可用，请重新选择。")}
              </p>
            )}
            {savedCredentialPassword && (
              <div className="pt-1">
                <ConnectionField label={t("已保存的密码")} htmlFor={`${formId}-saved-password`}>
                  <PasswordInput
                    key={initialCredential?.updatedAt}
                    id={`${formId}-saved-password`}
                    value={savedCredentialPassword}
                    placeholder="••••••••"
                    readOnly
                  />
                </ConnectionField>
              </div>
            )}
          </TabsContent>
          <TabsContent value="password" className="mt-3 space-y-1.5">
            <Label htmlFor={`${formId}-password`} className="text-[13px] text-muted-foreground">{t("密码")}</Label>
            <PasswordInput
              id={`${formId}-password`}
              value={password}
              onChange={(event) => setPasswordDraft(event.target.value)}
              allowReveal={!hasSavedPassword || canRevealSavedPassword}
            />
          </TabsContent>
          <TabsContent value="privateKey" className="mt-3 space-y-1.5">
            <Label htmlFor={`${formId}-key-path`} className="text-[13px] text-muted-foreground">{t("私钥路径")}</Label>
            <div className="flex items-center gap-2">
              <Input
                id={`${formId}-key-path`}
                className="min-w-0 flex-1"
                value={privateKey.path}
                placeholder={t(keyContent ? "已填写私钥内容" : "选择或输入私钥路径")}
                onChange={(event) => setKeyDraft({ ...privateKey, path: event.target.value, content: "", retainedContent: undefined })}
              />
              <Button type="button" variant="ghost" className="shrink-0 px-3" onClick={handleSelectKey}>{t("浏览")}</Button>
            </div>
            <details className="text-sm">
              <summary className="w-fit rounded-sm px-1 py-1 text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">
                {t("私钥内容和口令")}
              </summary>
              <div className="mt-2 grid gap-2">
                <Label htmlFor={`${formId}-key-content`} className="text-[13px] text-muted-foreground">{t("私钥内容")}</Label>
                <Textarea
                  id={`${formId}-key-content`}
                  value={privateKey.content}
                  placeholder={privateKey.retainedContent ? t("留空以保留已保存的私钥") : undefined}
                  onChange={(event) => setKeyDraft({ ...privateKey, content: event.target.value })}
                  rows={3}
                  spellCheck={false}
                  className="font-mono text-xs"
                />
                <Label htmlFor={`${formId}-key-passphrase`} className="text-[13px] text-muted-foreground">{t("私钥口令")}</Label>
                <Input
                  id={`${formId}-key-passphrase`}
                  type="password"
                  value={privateKey.passphrase}
                  onChange={(event) => setKeyDraft({ ...privateKey, passphrase: event.target.value })}
                  autoComplete="off"
                />
              </div>
            </details>
            {missingKey && <p className="text-xs text-destructive" role="alert">{t("请填写私钥路径或私钥内容。")}</p>}
          </TabsContent>
          <TabsContent value="prompt" className="mt-3">
            <p className="text-sm text-muted-foreground">{t("连接时可输入密码或选择凭据。")}</p>
          </TabsContent>
        </Tabs>
      </AuthenticationSection>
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
export function RdpForm({ onSubmit, submitLabel }: { onSubmit: (config: RDPConfig) => void; submitLabel: SubmitLabel }) {
  const { t } = useI18n();
  const formId = useId();
  const configuredRdpBackend = useSettingsStore((state) => state.rdpBackend);
  const fixedBackend = resolveRdpBackend(configuredRdpBackend);

  const [host, setHost] = useState("");
  const [port, setPort] = useState("3389");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [domain, setDomain] = useState("");
  const [nickname, setNickname] = useState("");
  const [credentialId, setCredentialId] = useState<string | undefined>();

  const parsedPort = Number(port);
  const canSubmit = Boolean(host && username) && isNetworkPort(parsedPort);
  const handleSubmit = () => {
    if (!canSubmit) return;
    onSubmit({
      host,
      port: parsedPort,
      username,
      credentialId,
      password: credentialId ? undefined : (password || undefined),
      domain: domain || undefined,
      nickname: nickname || undefined,
      backend: fixedBackend,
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
        <div className="grid grid-cols-2 gap-3">
          <ConnectionField label={t("用户名")} htmlFor={`${formId}-username`} required>
            <Input id={`${formId}-username`} value={username} onChange={(e) => setUsername(e.target.value)} required />
          </ConnectionField>
          <ConnectionField label={t("域")} htmlFor={`${formId}-domain`}>
            <Input id={`${formId}-domain`} value={domain} onChange={(e) => setDomain(e.target.value)} />
          </ConnectionField>
        </div>
        <ConnectionField label={t("密码")} htmlFor={`${formId}-password`}>
          <RemoteCredentialInput
            id={`${formId}-password`}
            value={password}
            selectedCredentialId={credentialId}
            placeholder={t("输入密码")}
            showUsername
            onManualChange={(nextPassword) => {
              setCredentialId(undefined);
              setPassword(nextPassword);
            }}
            onCredentialChange={(credential) => {
              setCredentialId(credential?.id);
              if (credential) setPassword("");
              if (credential?.username) setUsername(credential.username);
            }}
          />
        </ConnectionField>
      </AuthenticationSection>
      <p className="text-xs text-muted-foreground">
        {t("连接后，可右键点击会话标签，选择“适应窗口大小”来调整远程桌面分辨率。")}
      </p>
    </ConnectionFormLayout>
  );
}

/* ==================== VNC 表单 ==================== */
export function VncForm({ onSubmit, submitLabel }: { onSubmit: (config: VNCConfig) => void; submitLabel: SubmitLabel }) {
  const { t } = useI18n();
  const formId = useId();
  const [host, setHost] = useState("");
  const [port, setPort] = useState("5900");
  const [password, setPassword] = useState("");
  const [nickname, setNickname] = useState("");
  const [quality, setQuality] = useState(30);
  const [viewOnly, setViewOnly] = useState(false);
  const [credentialId, setCredentialId] = useState<string | undefined>();

  const parsedPort = Number(port);
  const canSubmit = Boolean(host) && isNetworkPort(parsedPort);
  const handleSubmit = () => {
    if (!canSubmit) return;
    onSubmit({
      host,
      port: parsedPort,
      credentialId,
      password: credentialId ? undefined : (password || undefined),
      nickname: nickname || undefined,
      shared: true,
      viewOnly,
      allowJpeg: true,
      quality,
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
        <ConnectionField label={t("密码")} htmlFor={`${formId}-password`}>
          <RemoteCredentialInput
            id={`${formId}-password`}
            value={password}
            selectedCredentialId={credentialId}
            placeholder={t("无密码时留空")}
            onManualChange={(nextPassword) => {
              setCredentialId(undefined);
              setPassword(nextPassword);
            }}
            onCredentialChange={(credential) => {
              setCredentialId(credential?.id);
              if (credential) setPassword("");
            }}
          />
        </ConnectionField>
      </AuthenticationSection>
      <Separator />
      <ConnectionField label={t("渲染质量")}>
        <div className="flex items-center gap-4">
          <Slider min={10} max={100} step={10} value={[quality]} onValueChange={(val) => setQuality(val[0])} className="flex-1" />
          <span className="text-sm w-8 text-right">{quality}%</span>
        </div>
      </ConnectionField>
      <ConnectionField label={t("仅查看")} description={t("连接后不发送鼠标与键盘输入")}>
        <div className="flex items-center gap-3">
          <Checkbox
            id="vnc-view-only-qc"
            checked={viewOnly}
            onCheckedChange={(checked) => setViewOnly(checked === true)}
          />
          <Label htmlFor="vnc-view-only-qc" className="text-sm text-muted-foreground">
            {t("只读模式")}
          </Label>
        </div>
      </ConnectionField>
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

export function SerialForm({ onSubmit, submitLabel }: { onSubmit: (config: SerialConfig) => void; submitLabel: SubmitLabel }) {
  const { t } = useI18n();
  const [config, setConfig] = useState<SerialConfig>(DEFAULT_SERIAL_CONFIG);
  const [availablePorts, setAvailablePorts] = useState<string[]>([]);
  const [loadingPorts, setLoadingPorts] = useState(false);

  useEffect(() => {
    loadPorts();
  }, []);

  const loadPorts = async () => {
    setLoadingPorts(true);
    try {
      const ports = await invokeTauri<string[]>("list_serial_ports", {}, { scope: "FE/dialog/connection-forms/serial" });
      setAvailablePorts(ports || []);
      if (!config.port && ports && ports.length > 0) {
        setConfig(c => ({ ...c, port: ports[0] }));
      }
    } catch (e) {
      logger.error("FE/dialog/connection-forms/serial", "获取串口列表失败", e);
    } finally {
      setLoadingPorts(false);
    }
  };

  const handleSubmit = () => {
    if (!config.port) return;
    onSubmit({ ...config, nickname: config.nickname || config.port });
  };

  return (
    <ConnectionFormLayout onSubmit={handleSubmit} submitLabel={submitLabel} disabled={!config.port}>
      <ConnectionField label={t("端口")} required>
        <div className="flex gap-2">
          <Input
            list="serial-ports-list-qc"
            value={config.port}
            onChange={(e) => setConfig({ ...config, port: e.target.value })}
            placeholder={loadingPorts ? t("加载中...") : t("选择或输入串口")}
          />
          <datalist id="serial-ports-list-qc">
            {availablePorts.map((p) => <option key={p} value={p} />)}
            {config.port && !availablePorts.includes(config.port) && <option value={config.port} />}
          </datalist>
          <HoverTooltip content={t("刷新端口列表")}>
            <Button type="button" variant="outline" size="icon" onClick={(e) => { e.preventDefault(); e.stopPropagation(); loadPorts(); }} aria-label={t("刷新端口列表")} className="shrink-0 h-9 w-9">
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" /><path d="M21 3v5h-5" /></svg>
            </Button>
          </HoverTooltip>
        </div>
      </ConnectionField>
      <ConnectionField label={t("名称")} description={t("留空时使用串口名称")}>
        <Input value={config.nickname || ""} onChange={(e) => setConfig({ ...config, nickname: e.target.value })} />
      </ConnectionField>
      <div className="grid grid-cols-2 gap-3">
        <ConnectionField label={t("波特率")}>
          <Select value={config.baudRate.toString()} onValueChange={(val) => setConfig({ ...config, baudRate: parseInt(val, 10) })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {[9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600].map(r => (
                <SelectItem key={r} value={r.toString()}>{r}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </ConnectionField>
        <ConnectionField label={t("数据位")}>
          <Select value={config.dataBits.toString()} onValueChange={(val) => setConfig({ ...config, dataBits: parseInt(val, 10) })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {[5, 6, 7, 8].map(r => <SelectItem key={r} value={r.toString()}>{r}</SelectItem>)}
            </SelectContent>
          </Select>
        </ConnectionField>
        <ConnectionField label={t("停止位")}>
          <Select value={config.stopBits.toString()} onValueChange={(val) => setConfig({ ...config, stopBits: parseInt(val, 10) })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {[1, 2].map(r => <SelectItem key={r} value={r.toString()}>{r}</SelectItem>)}
            </SelectContent>
          </Select>
        </ConnectionField>
        <ConnectionField label={t("校验位")}>
          <Select value={config.parity} onValueChange={(val: any) => setConfig({ ...config, parity: val })}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="None">None</SelectItem>
              <SelectItem value="Odd">Odd</SelectItem>
              <SelectItem value="Even">Even</SelectItem>
            </SelectContent>
          </Select>
        </ConnectionField>
      </div>
      <ConnectionField label={t("流控")}>
        <Select value={config.flowControl} onValueChange={(val: any) => setConfig({ ...config, flowControl: val })}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="None">None</SelectItem>
            <SelectItem value="Software">Software(XON/XOFF)</SelectItem>
            <SelectItem value="Hardware">Hardware(RTS/CTS)</SelectItem>
          </SelectContent>
        </Select>
      </ConnectionField>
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
  const canSubmit = Boolean(host) && isNetworkPort(parsedPort);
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
