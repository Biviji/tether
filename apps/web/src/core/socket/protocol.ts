/**
 * WebSocket messages between the phone and the agent, protocol v0.8.
 * Written by hand from packages/protocol/events.schema.json (generated later, Phase 4).
 * PROTOCOL.md has the rules around them, most importantly the ordering rules.
 */

export const PROTOCOL_MAJOR = 0;

// ---------------------------------------------------------------- phone -> agent
export type OpenMessage = { type: "open"; path: string; create?: boolean; resume?: boolean };
/** base, saved, client: which texts this one builds on, see "Merging" in PROTOCOL.md. */
export type WriteMessage = {
  type: "write"; path: string; content: string; seq: number; base?: string; saved?: string; client?: string;
};
export type RenameMessage = { type: "rename"; path: string; to: string };
export type DeleteMessage = { type: "delete"; path: string };
/** Create an empty folder (protocol 0.8). */
export type MkdirMessage = { type: "mkdir"; path: string };
export type CloseMessage = { type: "close" };
export type PingMessage = { type: "ping" };
/** "Running code" in PROTOCOL.md. `id` is chosen by the phone: 1 to 64 of A-Z a-z 0-9 - _. */
export type RunKind = "file" | "tests" | "command";
export type RunStartMessage = { type: "run.start"; id: string; kind: RunKind; path?: string; command?: string; cwd?: string };
export type RunStopMessage = { type: "run.stop"; id: string };

export type PhoneMessage =
  | OpenMessage | WriteMessage | RenameMessage | DeleteMessage | MkdirMessage | CloseMessage | PingMessage | RunStartMessage
  | RunStopMessage;

// ---------------------------------------------------------------- agent -> phone
export type HelloEvent = { type: "hello"; protocol: string; agent: string; root: string };
// base is missing from agents older than 0.3.
export type OpenedEvent = { type: "opened"; path: string; content: string; base?: string };
export type AckEvent = { type: "ack"; path: string; seq: number; base?: string; content?: string; conflicts?: number };
export type ExternalEvent = { type: "external"; path: string; content: string; base?: string };
export type RenamedEvent = { type: "renamed"; from: string; to: string };
export type DeletedEvent = { type: "deleted"; path: string };
/** The folder from `mkdir` is on disk. */
export type MadeEvent = { type: "made"; path: string };
export type ErrorCode = "invalid" | "not_found" | "conflict" | "unsupported" | "error";
export type ErrorEvent = { type: "error"; code: ErrorCode; message: string; op?: PhoneMessage["type"] };
export type PongEvent = { type: "pong" };
/** The run waits for someone at the PC to allow it. */
export type RunApprovalEvent = { type: "run.approval"; id: string; command: string; cwd: string };
/** The run has started; `started` is ISO 8601. */
export type RunStartedEvent = { type: "run.start"; id: string; command: string; cwd: string; started: string };
/** `at`: how many characters of output came before `data`. */
export type RunOutputEvent = { type: "run.output"; id: string; data: string; at: number };
export type RunReason = "exited" | "stopped" | "timeout" | "denied" | "blocked" | "failed";
export type RunFailure = "busy" | "invalid" | "not_found" | "unsupported" | "error";
export type RunExitEvent = {
  type: "run.exit"; id: string; reason: RunReason; code: number | null; duration: number; message?: string;
  error?: RunFailure;
};
export type RunEvent = RunApprovalEvent | RunStartedEvent | RunOutputEvent | RunExitEvent;

export type AgentEvent =
  | HelloEvent | OpenedEvent | AckEvent | ExternalEvent | RenamedEvent | DeletedEvent | MadeEvent | ErrorEvent | PongEvent
  | RunEvent;

const AGENT_EVENT_TYPES = new Set<AgentEvent["type"]>([
  "hello", "opened", "ack", "external", "renamed", "deleted", "made", "error", "pong", "run.approval", "run.start",
  "run.output", "run.exit",
]);

/**
 * Parse one frame. Returns null for anything that isn't a known event: newer agents may
 * send message types this phone doesn't know yet (see "Versions" in PROTOCOL.md).
 */
export function parseAgentEvent(raw: string): AgentEvent | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof data !== "object" || data === null) return null;
  const type = (data as { type?: unknown }).type;
  return AGENT_EVENT_TYPES.has(type as AgentEvent["type"]) ? (data as AgentEvent) : null;
}

/** True if this phone can talk to an agent announcing `protocol` ("<major>.<minor>"). */
export function isCompatible(protocol: string): boolean {
  const major = Number.parseInt(protocol.split(".")[0] ?? "", 10);
  return major === PROTOCOL_MAJOR;
}

/** True if an agent announcing `protocol` has what came in 0.`minor` (e.g. 5: running code). */
export function hasMinor(protocol: string, minor: number): boolean {
  const [major, rest] = protocol.split(".").map((part) => Number.parseInt(part, 10));
  return major === PROTOCOL_MAJOR && (rest ?? 0) >= minor;
}
