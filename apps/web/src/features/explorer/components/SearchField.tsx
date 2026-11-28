import { cx } from "@/components/cx";
import { SearchIcon } from "@/design/icons";
import styles from "./SearchField.module.css";

type SearchFieldProps =
  | { value: string; onChange: (query: string) => void; onActivate?: never; className?: string }
  /** Looks the same but is a button that opens the Search screen (board Files). */
  | { onActivate: () => void; value?: never; onChange?: never; className?: string };

/** The "Search files" field of the Files and Drawer boards: file names only for now. */
export function SearchField(props: SearchFieldProps) {
  if (props.onActivate) {
    return (
      <button type="button" className={cx(styles.search, styles.button, props.className)} onClick={props.onActivate}>
        <SearchIcon size={18} />
        <span className={styles.placeholder}>Search files</span>
      </button>
    );
  }
  const { value, onChange, className } = props;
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
