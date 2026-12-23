import { invokeRuntime } from "@/platform/tauriCore";
import { subscribeTheme } from "@/platform/themeWatch";

/** How the Android app uses the screen: inside the system bars, or immersive without them. */
export type AndroidFullScreen = "bars" | "immersive";

const FULL_SCREEN_KEY = "openidea.androidFullScreen";

export function androidFullScreen(): AndroidFullScreen {
  return localStorage.getItem(FULL_SCREEN_KEY) === "immersive" ? "immersive" : "bars";
}

export async function setAndroidFullScreen(mode: AndroidFullScreen): Promise<void> {
  localStorage.setItem(FULL_SCREEN_KEY, mode);
  await invokeRuntime("phone_immersive", { immersive: mode === "immersive" });
}

/** The Android activity owns the area outside the webview, including the status and navigation bars. */
export function installAndroidSystemBars(): () => void {
  if (!navigator.userAgent.includes("Android")) return () => {};

  let previous = "";
  const update = () => {
    // Full-screen gates and sheets cover the workbench frame.
    const surfaces = document.querySelectorAll("[data-phone-bar-surface]");
    const surface = surfaces[surfaces.length - 1] ?? document.body;
    const color = getComputedStyle(surface).backgroundColor;
    if (color === previous) return;
    const match = /^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/.exec(color);
    if (!match) return;
    previous = color;
    void invokeRuntime("phone_system_bars", { color: match.slice(1).map(Number) }).catch(() => {
      if (previous === color) previous = "";
    });
  };
  update();
  // The activity starts with the system bars shown.
  if (androidFullScreen() === "immersive") void setAndroidFullScreen("immersive").catch(() => {});
  const stopTheme = subscribeTheme(update);
  const observer = new MutationObserver(update);
  // Gates mount under #root, full-screen sheets are portalled into body.
  const root = document.getElementById("root");
  if (root) observer.observe(root, { childList: true });
  observer.observe(document.body, { childList: true });
  return () => {
    stopTheme();
    observer.disconnect();
  };
}
