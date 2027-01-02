import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { savedServer } from "./server";
import { canLaunchInTermux, launchInTermux, TERMUX_EVENT } from "./termux";

const URL_WITH_TOKEN = "http://127.0.0.1:8080/?token=abc123";
const URL_WITHOUT_TOKEN = "http://127.0.0.1:8080/";

/** The app's Android side: each `replies` entry answers one request for the server's address. */
function android(replies: object[], permission = "granted") {
  const pending = [...replies];
  const answer = (detail: object) =>
    setTimeout(() => window.dispatchEvent(new CustomEvent(TERMUX_EVENT, { detail })), 0);
  const bridge = {
    openServer: vi.fn(),
    startTermuxServer: vi.fn(() => "started"),
    askTermuxPermission: vi.fn(() => permission),
    requestTermuxUrl: vi.fn((id: string) => {
      const reply = pending.shift();
      if (reply) answer({ id, ...reply });
      return "requested";
    }),
  };
  (window as { OpenIdeaAndroid?: unknown }).OpenIdeaAndroid = bridge;
  return bridge;
}

/** Whether the local server answers; starting it in Termux turns it on. */
let up = false;
beforeEach(() => {
  up = false;
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => (up ? new Response() : Promise.reject(new TypeError("refused")))),
  );
});
afterEach(() => {
  delete (window as { OpenIdeaAndroid?: unknown }).OpenIdeaAndroid;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
});
const launch = (signal = new AbortController().signal) => launchInTermux(signal);

it("is offered only by an Android app that can ask Termux for the address", () => {
  expect(canLaunchInTermux()).toBe(false);
  (window as { OpenIdeaAndroid?: unknown }).OpenIdeaAndroid = { openServer: () => {}, startTermuxServer: () => "" };
  expect(canLaunchInTermux()).toBe(false);
  android([]);
  expect(canLaunchInTermux()).toBe(true);
});

it("connects to a server that already runs without starting another", async () => {
  up = true;
  const bridge = android([{ status: "url", url: URL_WITH_TOKEN }]);
  expect(await launch()).toEqual({ url: URL_WITH_TOKEN });
  expect(bridge.startTermuxServer).not.toHaveBeenCalled();
  expect(savedServer()).toBeNull();
});

it("starts a stopped server and waits for it", async () => {
  const bridge = android([{ status: "url", url: URL_WITH_TOKEN }]);
  bridge.startTermuxServer.mockImplementation(() => ((up = true), "started"));
  expect(await launch()).toEqual({ url: URL_WITH_TOKEN });
  expect(bridge.startTermuxServer).toHaveBeenCalledOnce();
});

it("asks for the address again when the first start creates the token", async () => {
  const bridge = android([
    { status: "url", url: URL_WITHOUT_TOKEN },
    { status: "url", url: URL_WITH_TOKEN },
  ]);
  bridge.startTermuxServer.mockImplementation(() => ((up = true), "started"));
  expect(await launch()).toEqual({ url: URL_WITH_TOKEN });
  expect(bridge.startTermuxServer).toHaveBeenCalledOnce();
  const ids = bridge.requestTermuxUrl.mock.calls.map(([id]) => id);
  expect(new Set(ids).size).toBe(2);
});

it("never opens a running server without its token", async () => {
  up = true;
  android([
    { status: "url", url: URL_WITHOUT_TOKEN },
    { status: "url", url: URL_WITHOUT_TOKEN },
  ]);
  expect(await launch()).toEqual({ problem: "no-answer" });
});

it.each([
  "http://box.lan:8080/?token=a",
  "http://127.0.0.1.evil.com/?token=a",
  "https://127.0.0.1:8080/?token=a",
  "http://user@127.0.0.1:8080/?token=a",
  "http://127.0.0.1:8080/other?token=a",
  "javascript:alert(1)",
  "",
])("refuses %j as the server's address", async (url) => {
  up = true;
  const bridge = android([{ status: "url", url }]);
  expect(await launch()).toEqual({ problem: "no-answer" });
  expect(bridge.startTermuxServer).not.toHaveBeenCalled();
});

it.each(["refused", "no-package"])("reports %s from Termux", async (status) => {
  const bridge = android([{ status }]);
  expect(await launch()).toEqual({ problem: status });
  expect(bridge.startTermuxServer).not.toHaveBeenCalled();
});

it("reports a missing Termux without sending it a command", async () => {
  const bridge = android([], "no-termux");
  expect(await launch()).toEqual({ problem: "no-termux" });
  expect(bridge.requestTermuxUrl).not.toHaveBeenCalled();
});

it.each([true, false])("waits for Android's permission question (granted: %s)", async (granted) => {
  up = true;
  const bridge = android([{ status: "url", url: URL_WITH_TOKEN }], "asking");
  const result = launch();
  await new Promise((r) => setTimeout(r, 5));
  expect(bridge.requestTermuxUrl).not.toHaveBeenCalled();
  window.dispatchEvent(new CustomEvent(TERMUX_EVENT, { detail: { granted } }));
  expect(await result).toEqual(granted ? { url: URL_WITH_TOKEN } : { problem: "permission" });
  expect(bridge.requestTermuxUrl).toHaveBeenCalledTimes(granted ? 1 : 0);
});

it("gives up when Termux never answers, and ignores another request's answer", async () => {
  vi.useFakeTimers();
  android([{ id: "other", status: "url", url: URL_WITH_TOKEN }]);
  const result = launch();
  await vi.advanceTimersByTimeAsync(15_000);
  expect(await result).toEqual({ problem: "no-answer" });
});

it("reports a server that doesn't start in time", async () => {
  vi.useFakeTimers();
  android([{ status: "url", url: URL_WITH_TOKEN }]);
  const result = launch();
  await vi.advanceTimersByTimeAsync(45_000);
  expect(await result).toEqual({ problem: "timeout" });
});

it("stops when the screen is left", async () => {
  const bridge = android([{ status: "url", url: URL_WITH_TOKEN }], "asking");
  const left = new AbortController();
  const result = launch(left.signal);
  left.abort();
  expect(await result).toBeNull();
  window.dispatchEvent(new CustomEvent(TERMUX_EVENT, { detail: { granted: true } }));
  expect(bridge.requestTermuxUrl).not.toHaveBeenCalled();
});
