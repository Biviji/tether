import { Logo } from "@/components/Logo";
import styles from "./SplashScreen.module.css";

/**
 * Board: Splash. The page the static export ships, so it shows the moment the app opens,
 * until the app has started and takes over (Connecting, then the app).
 */
export function SplashScreen() {
  return (
    <main className={styles.splash} aria-label="Tether is starting" aria-busy="true">
      <div className={styles.mark}>
        <Logo size={111} label="" />
      </div>
      <h1 className={styles.name}>Tether</h1>
    </main>
  );
}
