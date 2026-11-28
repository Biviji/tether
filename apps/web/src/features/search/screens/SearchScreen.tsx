"use client";

import { useEffect, useMemo, useState, type RefObject } from "react";
import { FileIcon } from "@/components/FileIcon";
import { matchFiles, type FileMatch } from "@/core/search/files";
import { SearchIcon } from "@/design/icons";
import styles from "./SearchScreen.module.css";

export interface SearchScreenProps {
  files: readonly string[];
  /** The field: the opener focuses it inside its own tap, which iOS needs to show the keyboard. */
  inputRef: RefObject<HTMLInputElement | null>;
  onOpen: (path: string) => void;
  onCancel: () => void;
}

/**
 * Board: Search. Finds files by name (Files). In project (searching inside files) is on the
 * board but comes later, so it is shown and disabled.
 */
export function SearchScreen({ files, inputRef, onOpen, onCancel }: SearchScreenProps) {
  const [query, setQuery] = useState("");
  const matches = useMemo(() => matchFiles(files, query), [files, query]);
  const typed = query.trim() !== "";

  useEffect(() => {
    inputRef.current?.focus();      // desktop; on a phone the opener has already done it
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancel();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [inputRef, onCancel]);

  return (
    <section className={styles.screen} aria-label="Search">
      <div className={styles.field}>
        <SearchIcon size={18} />
        <input
          ref={inputRef}
          type="search"
          aria-label="Search files"
          placeholder="Search files"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && matches[0]) onOpen(matches[0].path);
          }}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="go"
        />
        <button type="button" className={styles.cancel} onClick={onCancel}>Cancel</button>
      </div>

      <div className={styles.segment} role="group" aria-label="Search in">
        <button type="button" className={styles.seg} aria-pressed="true">Files</button>
        <button type="button" className={styles.seg} aria-pressed="false" disabled title="Searching inside files comes later">
          In project
        </button>
      </div>

      {!typed ? (
        <p className={styles.note}>Type part of a file or folder name.</p>
      ) : matches.length === 0 ? (
        <p className={styles.note}>No files match “{query.trim()}”.</p>
      ) : (
        <>
          <div className={styles.count} role="status">
            {matches.length} {matches.length === 1 ? "result" : "results"}
          </div>
          <ul className={styles.list} aria-label="Results">
            {matches.map((match) => (
              <li key={match.path}>
                <button type="button" className={styles.card} onClick={() => onOpen(match.path)}>
                  <span className={styles.top}>
                    <FileIcon path={match.path} size={18} />
                    <span className={styles.name}>
                      {match.in === "name" ? <Marked text={match.name} start={match.start} end={match.end} /> : match.name}
                    </span>
                  </span>
                  <span className={styles.where}>
                    <Where match={match} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

/** The second line: the folder, or the whole path when the hit is there. */
function Where({ match }: { match: FileMatch }) {
  if (match.in === "path") return <Marked text={match.path} start={match.start} end={match.end} />;
  return <>{match.dir || "project root"}</>;
}

function Marked({ text, start, end }: { text: string; start: number; end: number }) {
  return (
    <>
      {text.slice(0, start)}
      <mark className={styles.mark}>{text.slice(start, end)}</mark>
      {text.slice(end)}
    </>
  );
}
