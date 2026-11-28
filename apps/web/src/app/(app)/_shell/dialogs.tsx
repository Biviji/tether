"use client";

import { ConfirmDialog } from "@/components/ConfirmDialog";
import { PathDialog } from "@/components/PathDialog";
import { createStore, useStore } from "@/core/store/createStore";

/**
 * Promise-based dialogs for the flows in app/ (they run outside React):
 *   const path = await askForPath({...});   // null if cancelled
 *   const ok = await askToConfirm({...});
 * <DialogHost /> in the shell renders whichever is open.
 */

export interface PathRequest {
  title: string;
  submitLabel: string;
  initial: string;
  select?: [number, number];
  validate?: (path: string) => string;
  /** File type chips, see PathDialog. */
  types?: readonly string[];
  /** Ask for a folder, see PathDialog. */
  folder?: boolean;
}

export interface ConfirmRequest {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
}

interface DialogState {
  path: (PathRequest & { resolve: (path: string | null) => void }) | null;
  confirm: (ConfirmRequest & { resolve: (ok: boolean) => void }) | null;
}

const dialogs = createStore<DialogState>({ path: null, confirm: null });

export function askForPath(request: PathRequest): Promise<string | null> {
  dialogs.get().path?.resolve(null);
  return new Promise((resolve) => dialogs.set({ path: { ...request, resolve } }));
}

export function askToConfirm(request: ConfirmRequest): Promise<boolean> {
  dialogs.get().confirm?.resolve(false);
  return new Promise((resolve) => dialogs.set({ confirm: { ...request, resolve } }));
}

/** Close whatever is open, as if cancelled (e.g. the connection dropped). */
export function cancelDialogs(): void {
  const { path, confirm } = dialogs.get();
  path?.resolve(null);
  confirm?.resolve(false);
  dialogs.set({ path: null, confirm: null });
}

export function DialogHost() {
  const { path, confirm } = useStore(dialogs);
  const closePath = (value: string | null) => {
    path?.resolve(value);
    dialogs.set({ path: null });
  };
  const closeConfirm = (ok: boolean) => {
    confirm?.resolve(ok);
    dialogs.set({ confirm: null });
  };
  return (
    <>
      <PathDialog
        open={path !== null}
        title={path?.title ?? ""}
        submitLabel={path?.submitLabel ?? ""}
        initial={path?.initial ?? ""}
        select={path?.select}
        validate={path?.validate}
        types={path?.types}
        folder={path?.folder}
        onSubmit={closePath}
        onCancel={() => closePath(null)}
      />
      <ConfirmDialog
        open={confirm !== null}
        title={confirm?.title ?? ""}
        message={confirm?.message ?? ""}
        confirmLabel={confirm?.confirmLabel ?? ""}
        danger={confirm?.danger}
        onConfirm={() => closeConfirm(true)}
        onCancel={() => closeConfirm(false)}
      />
    </>
  );
}
