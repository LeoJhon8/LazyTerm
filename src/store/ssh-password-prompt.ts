import { create } from "zustand";
import type { SSHConfig } from "@/types/terminal";

type SshPasswordTarget = Pick<SSHConfig, "host" | "port" | "username">;

export type SshLoginChoice =
  | { password: string }
  | { credentialId: string; username: string }
  | ({ authType: "privateKey" } & Pick<SSHConfig, "privateKey" | "privateKeyPath" | "privateKeyPassphrase">);

export interface SshPasswordRequest extends SshPasswordTarget {
  id: string;
  jump: boolean;
  complete: (choice: SshLoginChoice | null) => void;
}

export const useSshPasswordPrompt = create<{ requests: SshPasswordRequest[] }>(() => ({
  requests: [],
}));

export function requestSshPassword(
  { host, port, username }: SshPasswordTarget,
  signal: AbortSignal,
  jump = false,
): Promise<SshLoginChoice | null> {
  if (signal.aborted) return Promise.resolve(null);

  return new Promise((resolve) => {
    const id = crypto.randomUUID();
    const cancel = () => complete(null);

    function complete(choice: SshLoginChoice | null) {
      signal.removeEventListener("abort", cancel);
      useSshPasswordPrompt.setState(({ requests }) => ({
        requests: requests.filter((request) => request.id !== id),
      }));
      resolve(choice);
    }

    signal.addEventListener("abort", cancel, { once: true });
    useSshPasswordPrompt.setState(({ requests }) => ({
      requests: [...requests, { id, host, port, username, jump, complete }],
    }));
  });
}
