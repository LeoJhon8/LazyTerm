import { useEffect, useState } from "react";
import { IS_MOBILE } from "@/lib/platform";
import { useCredentialsStore } from "@/store/credentials";
import { useSshPasswordPrompt } from "@/store/ssh-password-prompt";
import { useSftpPrompts } from "@/store/sftp-transfer";
import { CredentialVaultUnlockDialog } from "./CredentialVaultUnlockDialog";
import { SshPasswordPromptDialog } from "./SshPasswordPromptDialog";
import { SftpConflictDialog } from "./SftpConflictDialog";

export function PendingDialogs() {
  const vault = useCredentialsStore((state) => state.status);
  const login = useSshPasswordPrompt((state) => state.requests[0]);
  const conflict = useSftpPrompts((state) => IS_MOBILE ? undefined : state.requests[0]);
  const [active, setActive] = useState<string>();
  const loginKey = login && `ssh:${login.id}`;
  const conflictKey = conflict && `sftp:${conflict.requestId}`;
  const needsUnlock = vault === "locked" || vault === "error";
  const next = vault === "initializing" ? undefined : needsUnlock ? "vault" : loginKey ?? conflictKey;
  const showing = active !== undefined && (
    (active === "vault" && needsUnlock) || active === loginKey || active === conflictKey
  );

  // Prioritize only between prompts. Never interrupt an in-progress decision
  // or reuse the previous request's password or overwrite selection.
  useEffect(() => {
    if (showing || !next) return;
    // Radix keeps closed dialogs mounted during their exit animation.
    // Observe only while another open modal is blocking a pending prompt.
    const selector = '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]';
    const observer = new MutationObserver(showWhenFree);
    function showWhenFree() {
      if (document.querySelector(selector)) return;
      observer.disconnect();
      setActive(next);
    }
    observer.observe(document.body, {
      childList: true, subtree: true, attributes: true, attributeFilter: ["data-state"],
    });
    showWhenFree();
    return () => observer.disconnect();
  }, [showing, next]);

  if (active === "vault" && needsUnlock) return <CredentialVaultUnlockDialog />;
  if (login && active === loginKey) return <SshPasswordPromptDialog key={loginKey} request={login} />;
  if (conflict && active === conflictKey) return <SftpConflictDialog key={conflictKey} request={conflict} />;
  return null;
}
