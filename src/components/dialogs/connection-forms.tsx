import { HoverTooltip } from "@/components/ui/tooltip";
/**
 * 连接配置表单组件 — 供新建、临时连接和编辑弹窗共享
 * 包含本地终端、SSH、RDP、VNC、串口和 Telnet 表单
 */
import { useState, useEffect, useId } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Separator } from "@/components/ui/separator";
import { Slider } from "@/components/ui/slider";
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
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DialogFooter } from "@/components/ui/dialog";
import { open as openFileDialog } from "@tauri-apps/plugin-dialog";
import { readTextFile } from "@tauri-apps/plugin-fs";
import { ChevronDown, Eye, EyeOff, KeyRound, Settings } from "lucide-react";
import { invokeTauri } from "@/services/tauri";
import { logger } from "@/lib/logger";
import { isReusableCredential, isSessionCredential } from "@/lib/credential-vault";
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
import { IS_ANDROID } from "@/lib/platform";

/** 表单提交按钮的文案 key */
export type SubmitLabel = "立即创建" | "连接" | "保存" | "保存修改";

/* ==================== 通用表单字段布局 ==================== */
export function FormField({
  label,
  htmlFor,
  required,
  description,
  children,
}: {
  label: string;
  htmlFor?: string;
  required?: boolean;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid grid-cols-1 items-start gap-2 sm:grid-cols-4 sm:gap-4">
      <Label htmlFor={htmlFor} className="text-left text-[13px] leading-5 sm:pt-2.5 sm:text-right">
        {label}
        {required && <span className="text-destructive ml-0.5">*</span>}
      </Label>
      <div className="min-w-0 space-y-1.5 sm:col-span-3">
        {children}
        {description && <p className="text-xs leading-relaxed text-muted-foreground">{description}</p>}
      </div>
    </div>
  );
}

function PasswordInput({
  id,
  value,
  onChange,
  placeholder,
  autoFocus,
}: {
  id?: string;
  value: string;
  onChange: React.ChangeEventHandler<HTMLInputElement>;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  const { t } = useI18n();
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;
  const label = visible ? t("隐藏密码") : t("显示密码");

  return (
    <div className="relative">
      <Input
        id={id}
        type={visible ? "text" : "password"}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        autoComplete="off"
        autoFocus={autoFocus}
        className="password-input-native-reveal-hidden pr-10"
      />
      <HoverTooltip content={label}>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="absolute right-1 top-1/2 h-8 w-8 -translate-y-1/2"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => setVisible((current) => !current)}
          aria-label={label}
        >
          <Icon className="h-4 w-4" />
        </Button>
      </HoverTooltip>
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
  trailing,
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
  trailing?: React.ReactNode;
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
      {trailing}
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

/* ==================== 本地终端表单 ==================== */
export function LocalForm({
  onSubmit,
  submitLabel,
  initialConfig,
}: {
  onSubmit: (config: LocalConfig) => void;
  submitLabel: SubmitLabel;
  initialConfig?: LocalConfig;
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
    <form onSubmit={(event) => { event.preventDefault(); handleSubmit(); }} className="grid gap-4">
      <FormField label={t("名称")} description={t("留空时使用 Shell 名称")}>
        <Input value={nickname} onChange={(event) => setNickname(event.target.value)} />
      </FormField>
      <FormField label="Shell" required>
        <Select value={shell} onValueChange={handleShellChange}>
          <SelectTrigger>
            <SelectValue placeholder={t("选择终端类型")} />
          </SelectTrigger>
          <SelectContent>
            {shellOptions.map((item) => (
              <SelectItem key={item.path} value={item.path}>
                {item.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {shellOptions.length === 0 && (
          <p className="text-xs text-muted-foreground">{t("未检测到可用的终端")}</p>
        )}
      </FormField>
      <FormField label={t("工作目录")} description={isWsl ? t("可填写 Linux 路径，例如 /home/user/project。") : undefined}>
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
      </FormField>
      <FormField label={t("启动命令")} description={t("连接成功后自动执行，支持多行命令。")}>
        <Textarea
          value={startupCommand}
          onChange={(event) => setStartupCommand(event.target.value)}
          rows={4}
          placeholder={t("输入命令，支持换行")}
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
      </FormField>
      <FormField label={t("以管理员身份运行")}>
        <div className="flex h-9 items-center">
          <Checkbox checked={admin} onCheckedChange={(checked) => setAdmin(checked === true)} />
        </div>
      </FormField>
      <DialogFooter className="pt-2">
        <Button type="submit" disabled={!shell || directoryMismatch}>{t(submitLabel)}</Button>
      </DialogFooter>
    </form>
  );
}

/* ==================== SSH 表单 ==================== */
type SshPrivateKeyDraft = {
  method: "privateKey";
  path: string;
  content: string;
  retainedContent?: string;
  passphrase: string;
};

type SshAuthDraft = SshPrivateKeyDraft
  | { method: "password"; value: string }
  | { method: "credential"; id: string; authType: SSHConfig["authType"] };

export function SshForm({ initialConfig, onSubmit, submitLabel, onCancel }: {
  initialConfig?: SSHConfig;
  onSubmit: (config: SSHConfig) => void;
  submitLabel: SubmitLabel;
  onCancel?: () => void;
}) {
  const { t } = useI18n();
  const formId = useId();
  const [host, setHost] = useState(initialConfig?.host ?? "");
  const [port, setPort] = useState(initialConfig?.port?.toString() || "22");
  const [username, setUsername] = useState(initialConfig?.username ?? "");
  const [nickname, setNickname] = useState(initialConfig?.nickname ?? "");
  const [startupCommand, setStartupCommand] = useState(initialConfig?.startupCommand ?? "");
  const [authDraft, setAuthDraft] = useState<SshAuthDraft>();

  const unchangedAuth = authDraft ? undefined : initialConfig;
  const selection = authDraft?.method === "credential" ? authDraft : undefined;
  const selectedId = selection?.id ?? unchangedAuth?.credentialId;
  const selectedCredential = useCredentialsStore((state) => state.getCredential(selectedId));
  const selectedAuthType = selectedCredential?.type === "ssh-key" ? "privateKey"
    : selectedCredential?.type === "password" ? "password"
      : selection?.authType ?? unchangedAuth?.authType;
  const storedKey = selectedCredential?.type === "ssh-key" ? selectedCredential : undefined;
  const password = authDraft?.method === "password" ? authDraft.value : unchangedAuth?.password ?? "";
  const privateKey: SshPrivateKeyDraft = authDraft?.method === "privateKey" ? authDraft : {
    method: "privateKey",
    path: storedKey?.privateKeyPath ?? unchangedAuth?.privateKeyPath ?? "",
    content: "",
    retainedContent: storedKey?.privateKey ?? unchangedAuth?.privateKey,
    passphrase: (storedKey && isSessionCredential(storedKey)
      ? storedKey.privateKeyPassphrase
      : unchangedAuth?.privateKeyPassphrase) ?? "",
  };
  const keyContent = privateKey.content.trim() ? privateKey.content : privateKey.retainedContent;
  const missingKey = authDraft?.method === "privateKey" && Boolean(privateKey.passphrase && !privateKey.path && !keyContent);
  const credentialPlaceholder = selectedId && !selectedCredential ? t("所选凭据不可用，请重新选择。") : undefined;

  const selectCredential = (credential: Credential) => {
    setAuthDraft({ method: "credential", id: credential.id, authType: credential.type === "ssh-key" ? "privateKey" : "password" });
    if (credential.username) setUsername(credential.username);
  };

  const handleSelectKey = async () => {
    try {
      const selected = await openFileDialog({
        multiple: false,
        directory: false,
        title: t("选择私钥文件"),
        filters: [{ name: "All Files", extensions: ["*"] }],
      });
      if (!selected || typeof selected !== "string") return;
      const retainedContent = IS_ANDROID ? await readTextFile(selected) : undefined;
      setAuthDraft({ ...privateKey, path: selected, content: "", retainedContent });
    } catch (err) {
      logger.error("FE/dialog/connection-forms/ssh", "选择私钥文件失败", { err });
    }
  };

  const handleSubmit = () => {
    if (!host || !port || !username || missingKey) return;
    const parsedPort = parseInt(port, 10);
    let auth: Pick<SSHConfig, "authType" | "credentialId" | "password" | "privateKeyPath" | "privateKey" | "privateKeyPassphrase">;
    if (!authDraft) {
      auth = {
        authType: initialConfig?.authType ?? "password",
        credentialId: initialConfig?.credentialId,
        password: initialConfig?.password,
        privateKeyPath: initialConfig?.privateKeyPath,
        privateKey: initialConfig?.privateKey,
        privateKeyPassphrase: initialConfig?.privateKeyPassphrase,
      };
    } else if (authDraft.method === "credential") {
      auth = { authType: selectedAuthType ?? authDraft.authType, credentialId: authDraft.id };
    } else if (authDraft.method === "privateKey" && (privateKey.path || keyContent)) {
      auth = {
        authType: "privateKey",
        credentialId: keyContent || privateKey.passphrase ? initialConfig?.credentialId : undefined,
        privateKeyPath: privateKey.content.trim() || (IS_ANDROID && keyContent) ? undefined : privateKey.path || undefined,
        privateKey: keyContent,
        privateKeyPassphrase: privateKey.passphrase || undefined,
      };
    } else {
      auth = {
        authType: "password",
        credentialId: password ? initialConfig?.credentialId : undefined,
        password: password || undefined,
      };
    }
    onSubmit({
      host,
      port: parsedPort,
      username,
      ...auth,
      nickname: nickname || undefined,
      startupCommand: startupCommand.trim() ? startupCommand : undefined,
      keepAlive: parsedPort === 2222 ? undefined : true,
      keepAliveInterval: parsedPort === 2222 ? undefined : 60,
      readyTimeout: 30000,
    });
  };

  return (
    <form onSubmit={(e) => { e.preventDefault(); handleSubmit(); }} className="grid gap-4">
      <FormField label={t("主机地址")} htmlFor={`${formId}-host`} required>
        <Input id={`${formId}-host`} value={host} onChange={(e) => setHost(e.target.value)} required />
      </FormField>
      <FormField label={t("名称")} htmlFor={`${formId}-nickname`} description={t("留空时使用主机地址")}>
        <Input id={`${formId}-nickname`} value={nickname} onChange={(e) => setNickname(e.target.value)} />
      </FormField>
      <FormField label={t("端口")} htmlFor={`${formId}-port`} required>
        <Input id={`${formId}-port`} type="number" value={port} onChange={(e) => setPort(e.target.value)} required />
      </FormField>
      <FormField label={t("用户名")} htmlFor={`${formId}-username`} required>
        <Input id={`${formId}-username`} value={username} onChange={(e) => setUsername(e.target.value)} required />
      </FormField>
      <Separator />
      <FormField
        label={t("密码")}
        htmlFor={`${formId}-password`}
        description={t("清空密码、私钥和已选凭据后，连接时会打开 SSH 登录窗口。")}
      >
        <CredentialDropdownInput
          id={`${formId}-password`}
          inputType="password"
          value={password}
          selectedCredentialId={selectedAuthType === "password" ? selectedId : undefined}
          credentialTypes={["password"]}
          placeholder={selectedAuthType === "password" ? credentialPlaceholder : undefined}
          onManualChange={(value) => setAuthDraft({ method: "password", value })}
          onCredentialChange={(credential) => {
            if (credential) selectCredential(credential);
            else setAuthDraft({ method: "password", value: "" });
          }}
        />
      </FormField>
      <FormField label={t("私钥路径")} htmlFor={`${formId}-key-path`}>
        <CredentialDropdownInput
          id={`${formId}-key-path`}
          value={privateKey.path}
          selectedCredentialId={selectedAuthType === "privateKey" ? selectedId : undefined}
          credentialTypes={["ssh-key"]}
          placeholder={selectedAuthType === "privateKey" ? credentialPlaceholder : undefined}
          onManualChange={(path) => setAuthDraft({ ...privateKey, path, content: "", retainedContent: undefined })}
          onCredentialChange={(credential) => {
            if (credential) selectCredential(credential);
            else setAuthDraft({ method: "privateKey", path: "", content: "", passphrase: "" });
          }}
          trailing={<Button type="button" variant="outline" size="sm" onClick={handleSelectKey}>{t("浏览")}</Button>}
        />
      </FormField>
      <FormField label={t("私钥内容")} htmlFor={`${formId}-key-content`}>
        <Textarea
          id={`${formId}-key-content`}
          value={privateKey.content}
          placeholder={privateKey.retainedContent ? t("留空以保留已保存的私钥") : undefined}
          onChange={(event) => setAuthDraft({ ...privateKey, content: event.target.value })}
          rows={3}
          className="font-mono text-xs"
        />
      </FormField>
      <FormField label={t("私钥口令")} htmlFor={`${formId}-key-passphrase`}>
        <Input
          id={`${formId}-key-passphrase`}
          type="password"
          value={privateKey.passphrase}
          onChange={(event) => setAuthDraft({ ...privateKey, passphrase: event.target.value })}
          autoComplete="off"
        />
      </FormField>
      <Separator />
      <FormField label={t("启动命令")} htmlFor={`${formId}-startup-command`} description={t("连接成功后自动执行，支持多行命令。")}>
        <Textarea
          id={`${formId}-startup-command`}
          value={startupCommand}
          onChange={(event) => setStartupCommand(event.target.value)}
          placeholder={t("输入命令，支持换行")}
          rows={6}
          className="resize-y font-mono text-xs leading-5"
        />
      </FormField>
      <DialogFooter className="pt-2">
        {onCancel && <Button type="button" variant="outline" onClick={onCancel}>{t("取消")}</Button>}
        <Button type="submit" disabled={!host || !port || !username || missingKey}>{t(submitLabel)}</Button>
      </DialogFooter>
    </form>
  );
}

/* ==================== RDP 表单 ==================== */
export function RdpForm({ onSubmit, submitLabel }: { onSubmit: (config: RDPConfig) => void; submitLabel: SubmitLabel }) {
  const { t } = useI18n();
  const configuredRdpBackend = useSettingsStore((state) => state.rdpBackend);
  const fixedBackend = resolveRdpBackend(configuredRdpBackend);

  const [host, setHost] = useState("");
  const [port, setPort] = useState("3389");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [domain, setDomain] = useState("");
  const [nickname, setNickname] = useState("");
  const [credentialId, setCredentialId] = useState<string | undefined>();

  const handleSubmit = () => {
    if (!host || !username) return;
    onSubmit({
      host,
      port: parseInt(port, 10) || 3389,
      username,
      credentialId,
      password: credentialId ? undefined : (password || undefined),
      domain: domain || undefined,
      nickname: nickname || undefined,
      backend: fixedBackend,
    });
  };

  return (
    <form onSubmit={(e) => { e.preventDefault(); handleSubmit(); }} className="grid gap-4">
      <FormField label={t("主机地址")} required>
        <Input value={host} onChange={(e) => setHost(e.target.value)} required />
      </FormField>
      <FormField label={t("名称")} description="留空时使用主机地址">
        <Input value={nickname} onChange={(e) => setNickname(e.target.value)} />
      </FormField>
      <FormField label={t("端口")} required>
        <Input type="number" value={port} onChange={(e) => setPort(e.target.value)} required />
      </FormField>
      <FormField label={t("用户名")} required>
        <Input value={username} onChange={(e) => setUsername(e.target.value)} required />
      </FormField>
      <FormField label={t("域")}>
        <Input value={domain} onChange={(e) => setDomain(e.target.value)} />
      </FormField>
      <FormField label={t("密码")}>
        <CredentialDropdownInput
          inputType="password"
          value={password}
          selectedCredentialId={credentialId}
          credentialTypes={["password"]}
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
      </FormField>
      <p className="text-xs text-muted-foreground">
        {t("远程桌面尺寸将在连接时按当前窗口锁定；调整到期望大小后重连即可更新。")}
      </p>
      <DialogFooter className="pt-2">
        <Button type="submit" disabled={!host || !username}>{t(submitLabel)}</Button>
      </DialogFooter>
    </form>
  );
}

/* ==================== VNC 表单 ==================== */
export function VncForm({ onSubmit, submitLabel }: { onSubmit: (config: VNCConfig) => void; submitLabel: SubmitLabel }) {
  const { t } = useI18n();
  const [host, setHost] = useState("");
  const [port, setPort] = useState("5900");
  const [password, setPassword] = useState("");
  const [nickname, setNickname] = useState("");
  const [quality, setQuality] = useState(30);
  const [viewOnly, setViewOnly] = useState(false);
  const [credentialId, setCredentialId] = useState<string | undefined>();

  const handleSubmit = () => {
    if (!host) return;
    onSubmit({
      host,
      port: parseInt(port, 10) || 5900,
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
    <form onSubmit={(e) => { e.preventDefault(); handleSubmit(); }} className="grid gap-4">
      <FormField label={t("主机地址")} required>
        <Input value={host} onChange={(e) => setHost(e.target.value)} required />
      </FormField>
      <FormField label={t("名称")} description="留空时使用主机地址">
        <Input value={nickname} onChange={(e) => setNickname(e.target.value)} />
      </FormField>
      <FormField label={t("端口")} required>
        <Input type="number" value={port} onChange={(e) => setPort(e.target.value)} required />
      </FormField>
      <FormField label={t("密码")} description="无密码时留空">
        <CredentialDropdownInput
          inputType="password"
          value={password}
          selectedCredentialId={credentialId}
          credentialTypes={["password"]}
          onManualChange={(nextPassword) => {
            setCredentialId(undefined);
            setPassword(nextPassword);
          }}
          onCredentialChange={(credential) => {
            setCredentialId(credential?.id);
            if (credential) setPassword("");
          }}
        />
      </FormField>
      <Separator />
      <FormField label={t("渲染质量")}>
        <div className="flex items-center gap-4">
          <Slider min={10} max={100} step={10} value={[quality]} onValueChange={(val) => setQuality(val[0])} className="flex-1" />
          <span className="text-sm w-8 text-right">{quality}%</span>
        </div>
      </FormField>
      <FormField label={t("仅查看")} description={t("连接后不发送鼠标与键盘输入")}>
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
      </FormField>
      <DialogFooter className="pt-2">
        <Button type="submit" disabled={!host}>{t(submitLabel)}</Button>
      </DialogFooter>
    </form>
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
    <form onSubmit={(e) => { e.preventDefault(); handleSubmit(); }} className="grid gap-4">
      <FormField label={t("端口")} required>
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
      </FormField>
      <FormField label={t("名称")} description="留空时使用串口名称">
        <Input value={config.nickname || ""} onChange={(e) => setConfig({ ...config, nickname: e.target.value })} />
      </FormField>
      <FormField label={t("波特率")}>
        <Select value={config.baudRate.toString()} onValueChange={(val) => setConfig({ ...config, baudRate: parseInt(val, 10) })}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            {[9600, 19200, 38400, 57600, 115200, 230400, 460800, 921600].map(r => (
              <SelectItem key={r} value={r.toString()}>{r}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </FormField>
      <FormField label={t("数据位")}>
        <Select value={config.dataBits.toString()} onValueChange={(val) => setConfig({ ...config, dataBits: parseInt(val, 10) })}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            {[5, 6, 7, 8].map(r => <SelectItem key={r} value={r.toString()}>{r}</SelectItem>)}
          </SelectContent>
        </Select>
      </FormField>
      <FormField label={t("停止位")}>
        <Select value={config.stopBits.toString()} onValueChange={(val) => setConfig({ ...config, stopBits: parseInt(val, 10) })}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            {[1, 2].map(r => <SelectItem key={r} value={r.toString()}>{r}</SelectItem>)}
          </SelectContent>
        </Select>
      </FormField>
      <FormField label={t("校验位")}>
        <Select value={config.parity} onValueChange={(val: any) => setConfig({ ...config, parity: val })}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="None">None</SelectItem>
            <SelectItem value="Odd">Odd</SelectItem>
            <SelectItem value="Even">Even</SelectItem>
          </SelectContent>
        </Select>
      </FormField>
      <FormField label={t("流控")}>
        <Select value={config.flowControl} onValueChange={(val: any) => setConfig({ ...config, flowControl: val })}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="None">None</SelectItem>
            <SelectItem value="Software">Software(XON/XOFF)</SelectItem>
            <SelectItem value="Hardware">Hardware(RTS/CTS)</SelectItem>
          </SelectContent>
        </Select>
      </FormField>
      <DialogFooter className="pt-2">
        <Button type="submit" disabled={!config.port}>{t(submitLabel)}</Button>
      </DialogFooter>
    </form>
  );
}

/* ==================== Telnet 表单 ==================== */
export function TelnetForm({ onSubmit, submitLabel }: { onSubmit: (config: TelnetConfig) => void; submitLabel: SubmitLabel }) {
  const { t } = useI18n();
  const [host, setHost] = useState("");
  const [port, setPort] = useState("23");
  const [nickname, setNickname] = useState("");

  const handleSubmit = () => {
    if (!host) return;
    onSubmit({
      host,
      port: parseInt(port, 10) || 23,
      nickname: nickname || undefined,
    });
  };

  return (
    <form onSubmit={(e) => { e.preventDefault(); handleSubmit(); }} className="grid gap-4">
      <FormField label={t("主机地址")} required>
        <Input value={host} onChange={(e) => setHost(e.target.value)} required />
      </FormField>
      <FormField label={t("名称")} description="留空时使用主机地址">
        <Input value={nickname} onChange={(e) => setNickname(e.target.value)} />
      </FormField>
      <FormField label={t("端口")} required>
        <Input type="number" value={port} onChange={(e) => setPort(e.target.value)} required />
      </FormField>
      <DialogFooter className="pt-2">
        <Button type="submit" disabled={!host}>{t(submitLabel)}</Button>
      </DialogFooter>
    </form>
  );
}
