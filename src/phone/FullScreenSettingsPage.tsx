/** Settings › Appearance & Behavior › Full Screen on Android (the phone app only). */
import { Select, T } from "@/ui";
import { useSettingsForm } from "@/workbench/contributions";
import { androidFullScreen, setAndroidFullScreen, type AndroidFullScreen } from "./systemBars";
import styles from "./FullScreenSettingsPage.module.css";

const MODES = [
  { value: "bars", label: "Show system bars" },
  { value: "immersive", label: "Immersive" },
] as const;

export function FullScreenSettingsPage() {
  const mode = useSettingsForm().useExternal<AndroidFullScreen>(
    "androidFullScreen",
    androidFullScreen(),
    async (next) => {
      await setAndroidFullScreen(next);
      return next;
    },
  );
  return (
    <div className={styles.page}>
      <label className={styles.row}>
        <T>Full screen</T>
        <Select value={mode.value} options={MODES} onChange={mode.set} aria-label="Full screen" />
      </label>
      <p className={styles.hint}>
        <T>
          Show system bars keeps the Android status bar and the Samsung DeX taskbar. Immersive hides them; swipe from
          the edge of the screen to show them for a moment.
        </T>
      </p>
    </div>
  );
}
