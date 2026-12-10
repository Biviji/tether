import type { ComponentType, ReactNode } from "react";
import { cx } from "@/components/cx";
import { Dialog } from "@/components/Dialog";
import { FileIcon } from "@/components/FileIcon";
import { Tile } from "@/components/Tile";
import { FileOutlineIcon, LinkIcon, PlusIcon, RenameIcon, TrashIcon } from "@/design/icons";
import styles from "./FileMenu.module.css";

export type FileAction = "open" | "new-here" | "rename" | "copy-path" | "delete";

/**
 * Board: FileMenu. "Duplicate" from the board waits for a protocol message that doesn't exist yet,
 * so it is left out rather than faked. "New folder" lives in the Files toolbar.
 */
export function FileMenu({ path, root, onAction, onClose }: {
  path: string | null;
  root: string | null;
  onAction: (action: FileAction, path: string) => void;
  onClose: () => void;
}) {
  const name = path ? path.slice(path.lastIndexOf("/") + 1) : "";
  const pick = (action: FileAction) => () => {
    if (!path) return;
    onClose();
    onAction(action, path);
  };
  return (
    <Dialog
      open={path !== null}
      onClose={onClose}
      title={name}
      description={path ? `${root ?? "project"} / ${path}` : undefined}
      leading={path && <Tile tone="grey" size={40}><FileIcon path={path} size={22} /></Tile>}
    >
      <ul className={styles.list} role="menu" aria-label={`Actions for ${name}`}>
        <Item icon={FileOutlineIcon} onClick={pick("open")}>Open</Item>
        <Item icon={PlusIcon} onClick={pick("new-here")}>New file here</Item>
        <Item icon={RenameIcon} onClick={pick("rename")}>Rename</Item>
        <Item icon={LinkIcon} onClick={pick("copy-path")}>Copy path</Item>
        <li className={styles.divider} role="separator" />
        <Item icon={TrashIcon} danger onClick={pick("delete")}>Delete</Item>
      </ul>
    </Dialog>
  );
}

function Item({ icon: Icon, danger, onClick, children }: {
  icon: ComponentType<{ size?: number }>;
  danger?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <li role="none">
      <button type="button" role="menuitem" className={cx(styles.item, danger && styles.danger)} onClick={onClick}>
        <Icon size={20} />
        {children}
      </button>
    </li>
  );
}
