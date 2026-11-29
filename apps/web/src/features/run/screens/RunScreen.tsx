"use client";

import { useMemo, useState, type FormEvent } from "react";
import { Button } from "@/components/Button";
import { IconButton } from "@/components/IconButton";
import { EmptyState } from "@/components/EmptyState";
import { toast } from "@/components/Toast";
import { OUTDATED_AGENT } from "@/core/api/client";
import { baseName } from "@/core/paths";
import { useStore } from "@/core/store/createStore";
import { ChevronRightIcon, CloseIcon, WarningIcon } from "@/design/icons";
import { Terminal } from "../components/Terminal";
import { canRun, footer } from "../describe";
import { describeFailure, findFailure } from "../errors";
import { isFailure, verdict, visibleOutput, type RunEntry, type RunStore } from "../store";
import styles from "./RunScreen.module.css";

export interface RunScreenProps {
  run: RunStore;
  online: boolean;
  /** The agent is older than protocol 0.5 and can't run anything. */
  outdated: boolean;
  project: string | null;
  /** The file open in the editor: what Run file runs. */
  file: string | null;
  /** The project's files, to find the one an error points at. */
  files: readonly string[];
  onHistory: () => void;
  /** Open a project file at a line (RunError's "Open … at line …"). */
  onOpenAt: (path: string, line: number) => void;
}

/** How it ended, after the error itself: "The program exited with code 1." */
function ending(run: RunEntry): string {
  switch (verdict(run)) {
    case "timeout":
      return "It ran longer than the time limit and was stopped.";
    case "denied":
      return run.message || "It wasn't allowed on your PC.";
    case "blocked":
      return run.message || "Tether never runs that command.";
    default:
      return run.reason === "exited" ? `The program exited with code ${run.code}.` : run.message || "It couldn't start.";
  }
}

const TITLES: Partial<Record<string, string>> = { denied: "Not allowed", blocked: "Blocked" };

/** The last lines of the output, for Copy error when no traceback was found. */
const tail = (text: string, lines = 30) => text.replace(/\r\n?/g, "\n").trimEnd().split("\n").slice(-lines).join("\n");

/**
 * Boards: Run and RunError. The PC's terminal for the newest run, from this phone or another
 * one: its output live, how it ended, and a prompt to type a command. Run file runs the file
 * open in the editor; Tests runs the project's tests. When the run failed, a banner says where
 * (from the traceback), with buttons to open that line, copy the error or run it again.
 */
export function RunScreen({ run, online, outdated, project, file, files, onHistory, onOpenAt }: RunScreenProps) {
  const state = useStore(run.store);
  const [command, setCommand] = useState("");
  const current = state.runs.find((r) => r.id === state.current) ?? null;
  const busy = state.asking !== null || state.runs.some((r) => r.state !== "done");
  const shown = visibleOutput(state, current?.id ?? null);
  const cleared = current !== null && state.cleared?.id === current.id;
  const failedRun = current && current.state === "done" && isFailure(current) && !cleared ? current : null;
  const fullOutput = failedRun ? (state.output[failedRun.id]?.text ?? "") : "";
  const failure = useMemo(() => (failedRun ? findFailure(fullOutput, files) : null), [failedRun, fullOutput, files]);

  if (outdated) {
    return <EmptyState title="Update the agent">{OUTDATED_AGENT}</EmptyState>;
  }

  const runFile = () => {
    if (!canRun(file)) {
      toast("Open a Python or JavaScript file in the editor first", { tone: "danger" });
      return;
    }
    run.runFile(file);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const line = command.trim();
    if (line && run.runCommand(line)) setCommand("");
  };

  const copyError = async () => {
    try {
      await navigator.clipboard.writeText(failure?.excerpt || tail(fullOutput) || (failedRun ? ending(failedRun) : ""));
      toast("Error copied");
    } catch {
      toast("Couldn't copy here. Long-press the output instead.", { tone: "danger" });
    }
  };

  const lastLine = state.asking
    ? { text: "Starting…", tone: "muted" as const }
    : current && !(cleared && state.cleared?.done) ? footer(current) : null;

  return (
    <section className={styles.screen} aria-label="Run">
      <div className={styles.info}>
        <span className={styles.where}>PC terminal{project ? ` · ${project}` : ""}</span>
        <button type="button" className={styles.link} onClick={onHistory}>
          History
          <ChevronRightIcon size={16} />
        </button>
      </div>

      {failedRun && (
        <div className={styles.banner} role="alert">
          <WarningIcon size={22} className={styles.bannerIcon} />
          <div className={styles.bannerText}>
            <p className={styles.bannerTitle}>{TITLES[verdict(failedRun)] ?? "Run failed"}</p>
            <p className={styles.bannerBody}>
              {failure && describeFailure(failure) && (
                <>
                  {failure.error ?? "Error"} in <span className={styles.file}>{baseName(failure.path ?? failure.raw ?? "")}</span>
                  {failure.line !== null && `, line ${failure.line}`}.{" "}
                </>
              )}
              {ending(failedRun)}
            </p>
          </div>
          <IconButton label="Dismiss" look="plain" className={styles.dismiss} onClick={run.clear}>
            <CloseIcon size={18} />
          </IconButton>
        </div>
      )}

      <div className={styles.panel}>
        {current || state.asking ? (
          <Terminal
            label="Output"
            resetKey={`${state.asking ?? current?.id}:${cleared ? state.cleared?.at : ""}`}
            command={state.asking || cleared ? null : (current?.command ?? null)}
            output={state.asking ? { text: "", at: 0 } : shown}
            earlier={!cleared && shown.at > 0}
            footer={lastLine}
          />
        ) : (
          <p className={styles.empty}>
            {state.history === "loading" ? "Loading runs…" : "Run a file, the tests or a command. The output from your PC shows here."}
          </p>
        )}
        <form className={styles.prompt} onSubmit={submit}>
          <span className={styles.caret} aria-hidden="true">›</span>
          <input
            className={styles.input}
            value={command}
            onChange={(event) => setCommand(event.target.value)}
            placeholder={busy ? "Wait for the run to end" : "Type a command"}
            aria-label="Command to run on your PC"
            disabled={!online || busy}
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="go"
          />
        </form>
      </div>

      {failedRun ? (
        <div className={styles.recover}>
          {failure?.path && failure.line !== null && (
            <Button
              variant="primary"
              size="large"
              block
              className={styles.open}
              onClick={() => onOpenAt(failure.path!, failure.line!)}
            >
              Open {baseName(failure.path)} at line {failure.line}
            </Button>
          )}
          <div className={styles.pair}>
            <Button size="large" block className={styles.half} onClick={() => void copyError()}>
              Copy error
            </Button>
            <Button size="large" block className={styles.half} disabled={!online || busy} onClick={() => run.rerun(failedRun.id)}>
              Run again
            </Button>
          </div>
        </div>
      ) : (
      <div className={styles.actions}>
        <Button
          variant="primary"
          className={`${styles.action} ${styles.wide}`}
          disabled={!online || busy}
          onClick={runFile}
          title={canRun(file) ? `Run ${baseName(file)}` : undefined}
        >
          Run file
        </Button>
        <Button className={styles.action} disabled={!online || busy} onClick={() => run.runTests()}>
          Tests
        </Button>
        <Button
          className={styles.action}
          disabled={!online || !current || current.state === "done"}
          onClick={() => current && run.stop(current.id)}
        >
          Stop
        </Button>
        <Button className={styles.action} disabled={!current || (cleared && shown.text === "")} onClick={run.clear}>
          Clear
        </Button>
      </div>
      )}
    </section>
  );
}
