import type { CSSProperties, ReactNode } from "react";
import { baseName, extension } from "@/core/paths";

/** File type icons from the Icons board, 20 x 20. Colours come from tokens.css. */

const c = (name: string): CSSProperties => ({ color: `var(--color-file-${name})` });

const line = (children: ReactNode, width = 1.5) => (
  <g fill="none" stroke="currentColor" strokeWidth={width} strokeLinecap="round" strokeLinejoin="round">
    {children}
  </g>
);

const ICONS: Record<string, { style: CSSProperties; body: ReactNode }> = {
  py: {
    style: {},
    body: (
      <>
        <rect x="4.5" y="3.5" width="8" height="7" rx="3" style={{ fill: "var(--color-file-py-a)" }} />
        <rect x="7.5" y="9.5" width="8" height="7" rx="3" style={{ fill: "var(--color-file-py-b)" }} />
        <circle cx="7" cy="6" r=".9" style={{ fill: "var(--color-bg)" }} />
        <circle cx="13" cy="14" r=".9" style={{ fill: "var(--color-bg)" }} />
      </>
    ),
  },
  java: {
    style: c("java"),
    body: line(<><path d="M5.5 9h7v3a3 3 0 0 1-3 3h-1a3 3 0 0 1-3-3z" /><path d="M12.5 10h.8a1.5 1.5 0 0 1 0 3h-.8" /><path d="M7.5 3.5c-.9 1 .9 1.7 0 3M10.5 3.5c-.9 1 .9 1.7 0 3" /></>),
  },
  js: { style: c("js"), body: <text x="10" y="13.6" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="currentColor" style={{ fontFamily: "var(--font-ui)" }}>JS</text> },
  ts: { style: c("ts"), body: <text x="10" y="13.6" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="currentColor" style={{ fontFamily: "var(--font-ui)" }}>TS</text> },
  html: { style: c("html"), body: line(<path d="M7.5 6.5L4 10l3.5 3.5M12.5 6.5L16 10l-3.5 3.5" />, 1.7) },
  css: { style: c("css"), body: line(<path d="M8 4.5l-1 11M13 4.5l-1 11M4.5 8h11M4.5 12h11" />, 1.6) },
  json: { style: c("json"), body: line(<path d="M8 4.5c-1.6 0-2 .8-2 2v1.2c0 1-.6 1.6-1.6 1.6 1 0 1.6.6 1.6 1.6v1.2c0 1.2.4 2 2 2M12 4.5c1.6 0 2 .8 2 2v1.2c0 1 .6 1.6 1.6 1.6-1 0-1.6.6-1.6 1.6v1.2c0 1.2-.4 2-2 2" />) },
  md: { style: c("md"), body: line(<path d="M4.5 14V6l2.5 3 2.5-3v8M14 6v6M11.8 9.8L14 12l2.2-2.2" />, 1.6) },
  txt: { style: c("txt"), body: line(<path d="M5 6.5h10M5 10h10M5 13.5h6" />, 1.6) },
  cfg: {
    style: c("cfg"),
    body: line(<><path d="M4.5 7h11M4.5 13h11" /><circle cx="8" cy="7" r="1.8" style={{ fill: "var(--color-bg)" }} /><circle cx="12.5" cy="13" r="1.8" style={{ fill: "var(--color-bg)" }} /></>),
  },
  git: { style: c("git"), body: line(<><circle cx="6.5" cy="5.5" r="1.7" /><circle cx="6.5" cy="14.5" r="1.7" /><circle cx="13.5" cy="8.5" r="1.7" /><path d="M6.5 7.2v5.6M13.5 10.2c0 2.2-2 2.8-7 3" /></>) },
  sql: { style: c("sql"), body: line(<><path d="M5 6c0-1.4 2.2-2.5 5-2.5S15 4.6 15 6v8c0 1.4-2.2 2.5-5 2.5S5 15.4 5 14z" /><path d="M5 6c0 1.4 2.2 2.5 5 2.5S15 7.4 15 6M5 10c0 1.4 2.2 2.5 5 2.5S15 11.4 15 10" /></>, 1.4) },
  dart: { style: c("dart"), body: line(<><path d="M10 3.5l5.5 3.2v6.6L10 16.5l-5.5-3.2V6.7z" /><path d="M7 11l3-3 3 3" /></>) },
  xml: { style: c("xml"), body: line(<path d="M7.5 6.5L4 10l3.5 3.5M12.5 6.5L16 10l-3.5 3.5M11 5l-2 10" />, 1.6) },
  ino: { style: c("ino"), body: line(<><circle cx="7" cy="10" r="3.6" /><circle cx="13" cy="10" r="3.6" /><path d="M5.3 10h3.4M13 8.3v3.4M11.3 10h3.4" /></>) },
  img: { style: c("img"), body: <>{line(<><rect x="4" y="5" width="12" height="10" rx="2" /><path d="M4.5 13.5l3.5-3.5 3 3 2-2 2.5 2.5" /></>)}<circle cx="13" cy="8.2" r=".9" fill="currentColor" /></> },
  zip: { style: c("zip"), body: line(<><rect x="5" y="4" width="10" height="12" rx="2" /><path d="M10 4v12M8.2 6.5H10M10 8.5h1.8M8.2 10.5H10" /></>) },
  lock: { style: c("lock"), body: line(<><rect x="5" y="9" width="10" height="7" rx="2" /><path d="M7.5 9V7a2.5 2.5 0 0 1 5 0v2" /></>) },
  env: { style: c("env"), body: line(<><circle cx="7.5" cy="8" r="2.8" /><path d="M9.7 10.2l5.3 5.3M12.8 13.3l1.7-1.7" /></>) },
};

const BY_EXTENSION: Record<string, string> = {
  py: "py", pyi: "py", java: "java", kt: "java",
  js: "js", mjs: "js", cjs: "js", jsx: "js", ts: "ts", tsx: "ts", mts: "ts",
  html: "html", htm: "html", css: "css", scss: "css", json: "json", xml: "xml", svg: "xml",
  md: "md", markdown: "md", txt: "txt", log: "txt", csv: "txt",
  toml: "cfg", yaml: "cfg", yml: "cfg", ini: "cfg", cfg: "cfg", conf: "cfg",
  sql: "sql", dart: "dart", ino: "ino",
  png: "img", jpg: "img", jpeg: "img", gif: "img", webp: "img", ico: "img",
  zip: "zip", gz: "zip", tar: "zip", "7z": "zip", lock: "lock", env: "env",
};

/** Which icon a file gets, by name first (.gitignore, .env.local), then extension. */
export function iconKind(path: string): string {
  const name = baseName(path).toLowerCase();
  if (name.startsWith(".git")) return "git";
  if (name === ".env" || name.startsWith(".env.")) return "env";
  if (name.endsWith("-lock.json") || name.endsWith(".lock")) return "lock";
  return BY_EXTENSION[extension(path)] ?? "txt";
}

export function FileIcon({ path, size = 20, className }: { path: string; size?: number; className?: string }) {
  const kind = iconKind(path);
  const icon = ICONS[kind];
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" focusable="false" className={className} style={icon.style} data-kind={kind}>
      {icon.body}
    </svg>
  );
}

export function FolderIcon({ open = false, size = 20, className }: { open?: boolean; size?: number; className?: string }) {
  const stroke = { stroke: "var(--color-file-dir)", strokeWidth: 1.4, strokeLinejoin: "round" as const };
  const fill = { fill: "var(--color-file-dir)", fillOpacity: 0.2 };
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden="true" focusable="false" className={className}>
      {open ? (
        <>
          <path d="M2.5 14.2V6a1.8 1.8 0 0 1 1.8-1.8h3.2l1.6 2h5.6A1.8 1.8 0 0 1 16.5 8v1.2" fill="none" strokeLinecap="round" {...stroke} />
          <path d="M3.8 16h11.1a1.6 1.6 0 0 0 1.5-1.1l1.4-4a.9.9 0 0 0-.9-1.2H6.3a1.6 1.6 0 0 0-1.5 1.1L2.7 15.2A.7.7 0 0 0 3.8 16z" {...fill} {...stroke} />
        </>
      ) : (
        <path d="M2.5 6a1.8 1.8 0 0 1 1.8-1.8h3.2l1.6 2h6.6A1.8 1.8 0 0 1 17.5 8v6.2a1.8 1.8 0 0 1-1.8 1.8H4.3a1.8 1.8 0 0 1-1.8-1.8z" {...fill} {...stroke} />
      )}
    </svg>
  );
}
