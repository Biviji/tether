"use client";

import type { ReactNode } from "react";
import { cx } from "@/components/cx";
import { EmptyState } from "@/components/EmptyState";
import { ToastProvider } from "@/components/Toast";
import { useStore } from "@/core/store/createStore";
import { BottomNav } from "./BottomNav";
import { DialogHost } from "./dialogs";
import { Header } from "./Header";
import { navigation, showView, type View } from "./navigation";
import styles from "./Shell.module.css";

/** What each view shows until its feature is built. */
const PLACEHOLDERS: Record<View, { title: string; text: string }> = {
  files: { title: "No files yet", text: "Your project's files appear here once your PC is connected." },
  edit: { title: "Nothing open", text: "Open a file from Files to start editing." },
  git: { title: "Git is coming", text: "Status, diff, commit and push arrive in v0.3." },
  run: { title: "Run is coming", text: "Running files and tests arrives in v0.4." },
};

const LABELS: Record<View, string> = { files: "Files", edit: "Editor", git: "Git", run: "Run" };

export interface AppShellProps {
  /** Right side of the header, e.g. the connection pill. */
  status?: ReactNode;
  /** Content per view; a view without content shows its placeholder. */
  views?: Partial<Record<View, ReactNode>>;
  /** Shown above the view, e.g. the offline banner. */
  banner?: ReactNode;
  /** Replaces the views and the navigation, e.g. Connecting or NoComputer. */
  takeover?: ReactNode;
}

export function AppShell({ status, views = {}, banner, takeover }: AppShellProps) {
  const view = useStore(navigation, (s) => s.view);
  const direction = useStore(navigation, (s) => s.direction);
  const placeholder = PLACEHOLDERS[view];
  return (
    <ToastProvider>
      <div className={styles.shell}>
        <Header status={status} />
        {takeover ? (
          <main className={styles.main}>{takeover}</main>
        ) : (
          <>
            {banner}
            {/* A new element per view, so its slide-in plays on every switch. */}
            <main
              key={view}
              className={cx(styles.main, styles.view)}
              data-direction={direction}
              id={`view-${view}`}
              aria-label={LABELS[view]}
            >
              {views[view] ?? <EmptyState title={placeholder.title}>{placeholder.text}</EmptyState>}
            </main>
            <BottomNav current={view} onSelect={showView} />
          </>
        )}
      </div>
      <DialogHost />
    </ToastProvider>
  );
}
