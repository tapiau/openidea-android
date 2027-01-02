import { isLocalServer, reachable, startServer } from "./server";

/**
 * "Launch Server in Termux": opens the server on this device without an address to type. Termux
 * keeps its token in a file only Termux reads, so a short command there sends the address back
 * (`TermuxAddress.kt`), apart from the long-running `openidea-dex --no-app` that is the server.
 */
interface TermuxBridge {
  /** "granted", "no-termux", or "asking": `TERMUX_EVENT` then tells whether it was granted. */
  askTermuxPermission(): string;
  /** "requested": `TERMUX_EVENT` brings the answer with the same id. */
  requestTermuxUrl(id: string): string;
}

/** What Android answers: to the permission question, or to the address request `id`. */
type TermuxAnswer = { granted: boolean } | { id: string; status: string; url?: string };

/** Fired with a `TermuxAnswer` as its detail (`MainActivity.kt`). */
export const TERMUX_EVENT = "openidea:android-termux";

export type TermuxProblem = "no-termux" | "permission" | "refused" | "no-package" | "no-answer" | "timeout";
/** `null` when the screen was left. */
export type TermuxLaunch = { url: string } | { problem: TermuxProblem } | null;

const ANSWER_MS = 15_000;

const bridge = () => (window as unknown as { OpenIdeaAndroid?: Partial<TermuxBridge> }).OpenIdeaAndroid;

/** Whether this app can get the address from Termux (older Android builds can't). */
export const canLaunchInTermux = (): boolean => bridge()?.requestTermuxUrl !== undefined;

/** The first answer `pick` takes; `undefined` after `waitMs` or when `signal` aborts. */
function answer<T>(signal: AbortSignal, pick: (a: TermuxAnswer) => T | undefined, waitMs?: number) {
  return new Promise<T | undefined>((resolve) => {
    const done = (value?: T) => {
      window.removeEventListener(TERMUX_EVENT, listen);
      signal.removeEventListener("abort", left);
      clearTimeout(timer);
      resolve(value);
    };
    const listen = (e: Event) => {
      const value = pick((e as CustomEvent<TermuxAnswer>).detail);
      if (value !== undefined) done(value);
    };
    const left = () => done();
    const timer = waitMs === undefined ? undefined : setTimeout(done, waitMs);
    window.addEventListener(TERMUX_EVENT, listen);
    signal.addEventListener("abort", left);
    if (signal.aborted) done();
  });
}

const hasToken = (url: string) => Boolean(new URL(url).searchParams.get("token"));

let requests = 0;
/** The server's address from Termux, with its token once the server has started for the first time. */
async function requestAddress(signal: AbortSignal): Promise<TermuxLaunch> {
  const id = String(++requests);
  if (bridge()?.requestTermuxUrl?.(id) !== "requested") return { problem: "no-answer" };
  const got = await answer(signal, (a) => ("id" in a && a.id === id ? a : undefined), ANSWER_MS);
  if (signal.aborted) return null;
  if (got?.status === "refused" || got?.status === "no-package") return { problem: got.status };
  const url = got?.url;
  if (!url || !isLocalServer(url) || new URL(url).pathname !== "/") return { problem: "no-answer" };
  return { url };
}

/** Finds the server on this device, starting it in Termux if it isn't running. */
export async function launchInTermux(signal: AbortSignal): Promise<TermuxLaunch> {
  const asked = bridge()?.askTermuxPermission?.();
  if (asked === "asking") {
    const granted = await answer(signal, (a) => ("granted" in a ? a.granted : undefined));
    if (signal.aborted) return null;
    if (!granted) return { problem: "permission" };
  } else if (asked !== "granted") return { problem: "no-termux" };

  let address = await requestAddress(signal);
  if (!address || "problem" in address) return address;
  if (!(await reachable(address.url))) {
    if (signal.aborted) return null;
    if (!(await startServer(address.url))) return signal.aborted ? null : { problem: "timeout" };
  }
  if (signal.aborted) return null;
  // The first start creates the token.
  if (!hasToken(address.url)) address = await requestAddress(signal);
  return address && "url" in address && !hasToken(address.url) ? { problem: "no-answer" } : address;
}
