"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/Button";
import { EmptyState } from "@/components/EmptyState";
import { toast } from "@/components/Toast";
import { OUTDATED_AGENT } from "@/core/api/client";
import { baseName } from "@/core/paths";
import { useStore } from "@/core/store/createStore";
import { Terminal } from "../components/Terminal";
import { canRun, footer } from "../describe";
import { visibleOutput, type RunStore } from "../store";
import styles from "./RunScreen.module.css";

export interface RunScreenProps {
  run: RunStore;
  online: boolean;
  /** The agent is older than protocol 0.5 and can't run anything. */
  outdated: boolean;
  project: string | null;
  /** The file open in the editor: what Run file runs. */
  file: string | null;
}

/**
 * Board: Run. The PC's terminal for the newest run, from this phone or another one: its
 * output live, how it ended, and a prompt to type a command. Run file runs the file open in
 * the editor; Tests runs the project's tests.
 */
export function RunScreen({ run, online, outdated, project, file }: RunScreenProps) {
  const state = useStore(run.store);
  const [command, setCommand] = useState("");
  const current = state.runs.find((r) => r.id === state.current) ?? null;
  const busy = state.asking !== null || state.runs.some((r) => r.state !== "done");
  const shown = visibleOutput(state, current?.id ?? null);
  const cleared = current !== null && state.cleared?.id === current.id;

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

  const lastLine = state.asking
    ? { text: "Starting…", tone: "muted" as const }
    : current && !(cleared && state.cleared?.done) ? footer(current) : null;

  return (
    <section className={styles.screen} aria-label="Run">
      <div className={styles.info}>
        <span className={styles.where}>PC terminal{project ? ` · ${project}` : ""}</span>
      </div>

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
    </section>
  );
}
