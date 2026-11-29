import type { ComponentType, CSSProperties } from "react";
import { cx } from "@/components/cx";
import { CodeIcon, FolderIcon, GitIcon, RunIcon } from "@/design/icons";
import type { View } from "./navigation";
import styles from "./Shell.module.css";

const ITEMS: Array<{ view: View; label: string; Icon: ComponentType<{ size?: number }> }> = [
  { view: "files", label: "Files", Icon: FolderIcon },
  { view: "edit", label: "Edit", Icon: CodeIcon },
  { view: "git", label: "Git", Icon: GitIcon },
  { view: "run", label: "Run", Icon: RunIcon },
];

/** The bar along the bottom. One highlight glides to whichever tab is on, instead of each tab lighting up. */
export function BottomNav({ current, onSelect }: { current: View; onSelect: (view: View) => void }) {
  const index = ITEMS.findIndex((item) => item.view === current);
  const place = { "--nav-count": ITEMS.length, "--nav-index": index } as CSSProperties;
  return (
    <nav className={styles.nav} aria-label="Main" style={place}>
      <span className={styles.navHighlight} aria-hidden="true" />
      {ITEMS.map(({ view, label, Icon }) => {
        const active = view === current;
        return (
          <button
            key={view}
            type="button"
            className={cx(styles.navItem, active && styles.navItemActive)}
            aria-current={active ? "page" : undefined}
            onClick={() => onSelect(view)}
          >
            <span className={styles.navIcon}>
              <Icon size={22} />
            </span>
            <span>{label}</span>
          </button>
        );
      })}
    </nav>
  );
}
