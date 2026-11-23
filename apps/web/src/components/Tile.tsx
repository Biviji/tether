import type { CSSProperties, ReactNode } from "react";
import styles from "./Tile.module.css";
import { cx } from "./cx";

export type TileTone = "grey" | "orange" | "green" | "red";

export interface TileProps {
  tone?: TileTone;
  /** Square size in px (boards use 26 to 44). */
  size?: number;
  children: ReactNode;
  /** Tiles are decorative unless they carry the only description of something. */
  label?: string;
  className?: string;
}

/** A tinted glass square holding an icon (board .gt). */
export function Tile({ tone = "grey", size = 40, children, label, className }: TileProps) {
  const style = { "--tile-size": `${size}px` } as CSSProperties;
  return (
    <span
      className={cx(styles.tile, styles[tone], className)}
      style={style}
      data-tone={tone}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {children}
    </span>
  );
}
