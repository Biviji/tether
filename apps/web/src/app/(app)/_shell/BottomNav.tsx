import type { ComponentType } from "react";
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

export function BottomNav({ current, onSelect }: { current: View; onSelect: (view: View) => void }) {
  return (
    <nav className={styles.nav} aria-label="Main">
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
            <Icon size={22} />
            <span>{label}</span>
          </button>
        );
      })}
    </nav>
  );
}
