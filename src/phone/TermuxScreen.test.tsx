import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { PhoneGate } from "./PhoneGate";
import { phoneStatus } from "./route";
import { savedServer } from "./server";
import { launchInTermux, type TermuxLaunch } from "./termux";

vi.mock("@tauri-apps/api/event", async (original) => ({
  ...(await original<typeof import("@tauri-apps/api/event")>()),
  listen: async () => () => {},
}));
vi.mock("./route", async (original) => ({
  ...(await original<typeof import("./route")>()),
  phoneStatus: vi.fn(),
}));
vi.mock("./termux", async (original) => ({
  ...(await original<typeof import("./termux")>()),
  launchInTermux: vi.fn(),
}));

const URL_WITH_TOKEN = "http://127.0.0.1:8080/?token=abc123";
const ACTION = /^Launch Server in Termux/;
const openServer = vi.fn();
const askTermuxPermission = vi.fn();
const startTermuxServer = vi.fn(() => "no-termux");
const launch = vi.mocked(launchInTermux);

beforeEach(() => {
  vi.mocked(phoneStatus).mockResolvedValue({ desktops: [], hosts: [], connected: false });
  (window as { OpenIdeaAndroid?: unknown }).OpenIdeaAndroid = {
    openServer,
    askTermuxPermission,
    startTermuxServer,
    requestTermuxUrl: vi.fn(),
  };
});
afterEach(() => {
  delete (window as { OpenIdeaAndroid?: unknown }).OpenIdeaAndroid;
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});
const mount = () => render(<PhoneGate visible onOpened={vi.fn()} />);
const start = async () => fireEvent.click(await screen.findByRole("button", { name: ACTION }));

it("is offered beside the remote choices and asks Termux nothing until chosen", async () => {
  mount();
  expect(await screen.findByRole("button", { name: ACTION })).toBeVisible();
  for (const name of [/^Scan QR Code/, /^Connect via SSH/, /^Connect to Server/])
    expect(screen.getByRole("button", { name })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: /^Connect via SSH/ }));
  expect(askTermuxPermission).not.toHaveBeenCalled();
  expect(launch).not.toHaveBeenCalled();
});

it("isn't offered outside the Android app", async () => {
  delete (window as { OpenIdeaAndroid?: unknown }).OpenIdeaAndroid;
  mount();
  await screen.findByRole("button", { name: "Scan QR Code" });
  expect(screen.queryByRole("button", { name: ACTION })).toBeNull();
});

it("does not start Termux when the manual server address is unreachable", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("unreachable")));
  mount();
  fireEvent.click(await screen.findByRole("button", { name: /^Connect to Server/ }));
  fireEvent.click(screen.getByRole("button", { name: "Connect" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Can't reach");
  expect(startTermuxServer).not.toHaveBeenCalled();
});

it("opens the workbench with the token and never shows it", async () => {
  launch.mockResolvedValue({ url: URL_WITH_TOKEN });
  const { container } = mount();
  await start();
  await waitFor(() => expect(openServer).toHaveBeenCalledExactlyOnceWith(URL_WITH_TOKEN));
  expect(savedServer()).toBe(URL_WITH_TOKEN);
  // Back from the workbench lands on the saved server's screen.
  expect(await screen.findByRole("textbox", { name: "Server address" })).toHaveValue("127.0.0.1:8080");
  expect(container.innerHTML).not.toContain("abc123");
});

it.each([
  ["no-termux", /Install Termux/, /openidea-termux\.tar\.gz/],
  ["no-package", /isn't installed in Termux/, /openidea-termux\.tar\.gz/],
  ["refused", /doesn't let other apps run commands/, /allow-external-apps/],
  ["no-answer", /Termux didn't send/, /^openidea-dex$/],
  ["timeout", /didn't start in time/, /^openidea-dex$/],
] as const)("explains %s with a command to copy, and tries again", async (problem, text, command) => {
  launch.mockResolvedValueOnce({ problem }).mockResolvedValueOnce({ url: URL_WITH_TOKEN });
  mount();
  await start();
  expect(await screen.findByRole("alert")).toHaveTextContent(text);
  expect(screen.getByText(command)).toBeVisible();
  expect(openServer).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Try Again" }));
  await waitFor(() => expect(openServer).toHaveBeenCalledExactlyOnceWith(URL_WITH_TOKEN));
});

it("says where to allow a denied permission", async () => {
  launch.mockResolvedValueOnce({ problem: "permission" });
  mount();
  await start();
  expect(await screen.findByRole("alert")).toHaveTextContent(/Permissions/);
  expect(screen.getByRole("button", { name: "Try Again" })).toBeEnabled();
});

it("returns to the remote choices, and a late answer opens nothing", async () => {
  let finish!: (result: TermuxLaunch) => void;
  launch.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
  mount();
  await start();
  expect(await screen.findByText("Starting openidea-server in Termux…")).toHaveAttribute("role", "status");
  fireEvent.keyDown(window, { key: "Escape" });
  expect(await screen.findByRole("button", { name: "Scan QR Code" })).toBeVisible();
  expect(launch.mock.calls[0]![0].aborted).toBe(true);
  await act(async () => finish({ url: URL_WITH_TOKEN }));
  expect(openServer).not.toHaveBeenCalled();
  expect(savedServer()).toBeNull();
});
