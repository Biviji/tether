/**
 * The conflict markers the agent writes when the phone and the PC changed the same lines
 * (PROTOCOL.md, "Merging"; modules/sync/merge.py), and resolving them all one way.
 */

export const PHONE_MARK = "<<<<<<< phone";
export const SPLIT_MARK = "=======";
export const PC_MARK = ">>>>>>> PC";

/** Lines shown around a conflict on the Conflict screen. */
export const CONTEXT_LINES = 2;

export interface Conflict {
  /** Up to CONTEXT_LINES unchanged lines before and after. */
  before: string[];
  after: string[];
  phone: string[];
  pc: string[];
}

type Part = { kind: "text"; lines: string[] } | { kind: "conflict"; phone: string[]; pc: string[] };

/** The text as plain runs and conflict blocks. A marker without its partners stays text. */
function parts(text: string): Part[] {
  const lines = text.split("\n");
  const out: Part[] = [];
  const plain: string[] = [];
  const flush = () => {
    if (plain.length) out.push({ kind: "text", lines: plain.splice(0) });
  };
  for (let i = 0; i < lines.length; i++) {
    if (lines[i] === PHONE_MARK) {
      const split = lines.indexOf(SPLIT_MARK, i + 1);
      const end = split === -1 ? -1 : lines.indexOf(PC_MARK, split + 1);
      const nested = split !== -1 && lines.slice(i + 1, split).includes(PHONE_MARK);
      if (split !== -1 && end !== -1 && !nested) {
        flush();
        out.push({ kind: "conflict", phone: lines.slice(i + 1, split), pc: lines.slice(split + 1, end) });
        i = end;
        continue;
      }
    }
    plain.push(lines[i]);
  }
  flush();
  return out;
}

export function findConflicts(text: string): Conflict[] {
  const all = parts(text);
  return all.flatMap((part, i) => {
    if (part.kind !== "conflict") return [];
    const prev = all[i - 1];
    const next = all[i + 1];
    return [{
      before: prev?.kind === "text" ? prev.lines.slice(-CONTEXT_LINES) : [],
      after: next?.kind === "text" ? next.lines.slice(0, CONTEXT_LINES) : [],
      phone: part.phone,
      pc: part.pc,
    }];
  });
}

/** Every conflict replaced by one side's lines: "Keep mine" / "Keep PC's". */
export function resolveConflicts(text: string, keep: "phone" | "pc"): string {
  return parts(text).flatMap((part) => (part.kind === "text" ? part.lines : part[keep])).join("\n");
}

/** Lines of `side` that the other side doesn't have: the highlighted ones on the board. */
export function differing(side: readonly string[], other: readonly string[]): boolean[] {
  const rest = new Map<string, number>();
  for (const line of other) rest.set(line, (rest.get(line) ?? 0) + 1);
  return side.map((line) => {
    const left = rest.get(line) ?? 0;
    if (left > 0) {
      rest.set(line, left - 1);
      return false;
    }
    return true;
  });
}
