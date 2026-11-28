import { SearchIcon } from "@/design/icons";
import { cx } from "@/components/cx";
import styles from "./SearchField.module.css";

/** The "Search files" field of the Files and Drawer boards (file names; content search comes later). */
export function SearchField({ value, onChange, className }: { value: string; onChange: (query: string) => void; className?: string }) {
  return (
    <label className={cx(styles.search, className)}>
      <SearchIcon size={18} />
      <span className="visually-hidden">Search files</span>
      <input
        type="search"
        placeholder="Search files"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        enterKeyHint="search"
      />
    </label>
  );
}
