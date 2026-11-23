"use client";

import type { ReactNode } from "react";
import { EmptyState } from "@/components/EmptyState";
import { ToastProvider } from "@/components/Toast";
import { useStore } from "@/core/store/createStore";
import { BottomNav } from "./BottomNav";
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

export interface AppShellProps {
  /** Right side of the header, e.g. the connection pill. */
  status?: ReactNode;
  /** Content per view; a view without content shows its placeholder. */
  views?: Partial<Record<View, ReactNode>>;
}

export function AppShell({ status, views = {} }: AppShellProps) {
  const view = useStore(navigation, (s) => s.view);
  const placeholder = PLACEHOLDERS[view];
  return (
    <ToastProvider>
      <div className={styles.shell}>
        <Header status={status} />
        <main className={styles.main} id={`view-${view}`} aria-label={placeholder.title}>
          {views[view] ?? <EmptyState title={placeholder.title}>{placeholder.text}</EmptyState>}
        </main>
        <BottomNav current={view} onSelect={showView} />
      </div>
    </ToastProvider>
  );
}
