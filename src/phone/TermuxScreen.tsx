import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useTx } from "@/platform/i18n";
import { Button, Spinner, T } from "@/ui";
import { PageBar, SetupCommand } from "./connections";
import { launchInTermux, type TermuxProblem } from "./termux";
import styles from "./PhoneGate.module.css";

// ANDROID.md › Install, as one command.
const INSTALL =
  "pkg upgrade && pkg install curl git && curl -fL https://github.com/tapiau/openidea-android/releases/latest/download/openidea-termux.tar.gz | tar -xz -C $PREFIX && openidea-update";
const ALLOW_APPS =
  "mkdir -p ~/.termux && echo 'allow-external-apps = true' >> ~/.termux/termux.properties && termux-reload-settings";

const COMMANDS: Record<TermuxProblem, string | null> = {
  "no-termux": INSTALL,
  "no-package": INSTALL,
  permission: null,
  refused: ALLOW_APPS,
  "no-answer": "openidea-dex",
  timeout: "openidea-dex",
};

function Explanation({ problem }: { problem: TermuxProblem }) {
  switch (problem) {
    case "no-termux":
      return <T>Install Termux from F-Droid or GitHub and open it. Then run this command in it:</T>;
    case "no-package":
      return <T>The OpenIDEA server isn't installed in Termux. Run this command in Termux:</T>;
    case "permission":
      return (
        <T>
          OpenIDEA may not run commands in Termux. Allow it in Android's Settings › Apps › OpenIDEA › Permissions, then
          try again.
        </T>
      );
    case "refused":
      return <T>Termux doesn't let other apps run commands. To allow it, run this command in Termux:</T>;
    case "no-answer":
      return <T>Termux didn't send the server's address. Run this command in Termux: it opens this app, connected.</T>;
    case "timeout":
      return <T>The server didn't start in time. Run this command in Termux to start it and see any errors:</T>;
  }
}

/** Starts the server on this device and hands over its address; what is missing is explained here. */
export function TermuxScreen({ onBack, onReady }: { onBack: () => void; onReady: (url: string) => void }) {
  const t = useTx();
  const [attempt, setAttempt] = useState(0);
  const [problem, setProblem] = useState<TermuxProblem>();
  const feedback = useRef<HTMLParagraphElement>(null);
  const ready = useEffectEvent(onReady);
  useEffect(() => {
    const left = new AbortController();
    void launchInTermux(left.signal).then((result) => {
      if (!result || left.signal.aborted) return;
      if ("url" in result) ready(result.url);
      else setProblem(result.problem);
    });
    return () => left.abort();
  }, [attempt]);
  useEffect(() => {
    if (problem) feedback.current?.focus();
  }, [problem]);

  const command = problem && COMMANDS[problem];
  return (
    <>
      <PageBar title={t("Launch Server in Termux")} back={onBack} />
      <div className={styles.panel}>
        <div className={styles.form}>
          {problem ? (
            <div className={styles.step}>
              <p ref={feedback} role="alert" tabIndex={-1} className={styles.error}>
                <Explanation problem={problem} />
              </p>
              {command && <SetupCommand command={command} />}
            </div>
          ) : (
            <p role="status">
              <T>Starting openidea-server in Termux…</T>
            </p>
          )}
          <div className={styles.actions}>
            <Button
              variant="primary"
              disabled={!problem}
              onClick={() => {
                setProblem(undefined);
                setAttempt((n) => n + 1);
              }}
            >
              {problem ? <T>Try Again</T> : <Spinner />}
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}
