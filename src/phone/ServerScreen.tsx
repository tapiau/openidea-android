import { useEffect, useRef, useState } from "react";
import { tx, useTx } from "@/platform/i18n";
import { Button, Input, Spinner, T } from "@/ui";
import { PageBar } from "./connections";
import { DEFAULT_SERVER, normalizeServer, openServer, reachable, savedServer, serverLabel } from "./server";
import styles from "./PhoneGate.module.css";

type State = "idle" | "connecting" | "open" | "offline";

/** An OpenIDEA server's address; its workbench opens over this screen, and Back from it returns here. */
export function ServerScreen({ url, onBack }: { url?: string; onBack: () => void }) {
  const t = useTx();
  // The field shows where the server is; a saved URL keeps its token until the address changes.
  const [known] = useState(() => url ?? savedServer() ?? DEFAULT_SERVER);
  const [address, setAddress] = useState(() => serverLabel(known));
  const [state, setState] = useState<State>(url ? "connecting" : "idle");
  const attempt = useRef(0);
  const target = address === serverLabel(known) ? known : normalizeServer(address);

  async function connect(to: string) {
    const id = ++attempt.current;
    setState("connecting");
    const ok = await reachable(to);
    if (id !== attempt.current) return;
    if (ok) openServer(to);
    setState(ok ? "open" : "offline");
  }
  useEffect(() => {
    if (url) void connect(url);
    return () => {
      attempt.current++;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url]);

  const busy = state === "connecting";
  return (
    <>
      <PageBar title={t("Connect to Server")} back={onBack} />
      <div className={styles.panel}>
        <form
          className={styles.form}
          onSubmit={(event) => {
            event.preventDefault();
            if (target && !busy) void connect(target);
          }}
        >
          <div className={styles.step}>
            <label className={styles.step}>
              <T>Server address</T>
              <Input
                value={address}
                onChange={(e) => setAddress(e.currentTarget.value)}
                inputMode="url"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="go"
                readOnly={busy}
              />
            </label>
            {state === "offline" && (
              <p role="alert" className={styles.error}>
                {tx`Can't reach ${serverLabel(target ?? address)}`}{" "}
                <T>Make sure openidea-server --web is running, for example in Termux on this device.</T>
              </p>
            )}
          </div>
          <div className={styles.actions}>
            <Button type="submit" variant="primary" disabled={busy || !target}>
              {busy ? <Spinner /> : <T>Connect</T>}
            </Button>
          </div>
        </form>
      </div>
    </>
  );
}
