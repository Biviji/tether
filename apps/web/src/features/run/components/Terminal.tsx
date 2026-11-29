"use client";

import "@xterm/xterm/css/xterm.css";
import type { FitAddon } from "@xterm/addon-fit";
import type { Terminal as XTerm } from "@xterm/xterm";
import { useEffect, useRef, useState } from "react";
import { cx } from "@/components/cx";
import type { Output } from "../store";
import styles from "./Terminal.module.css";

export type LineTone = "muted" | "ok" | "danger";

export interface TerminalProps {
  /** A new key starts over with an empty terminal: another run, or Clear. */
  resetKey: string;
  /** The command line, shown first as "$ command". */
  command: string | null;
  output: Output;
  /** The agent no longer has the start of the output (it keeps the last 100,000 characters). */
  earlier?: boolean;
  /** A last line after the output: how the run ended, or that it waits for the PC. */
  footer?: { text: string; tone: LineTone } | null;
  label: string;
  className?: string;
}

interface Written {
  key: string;
  command: string | null;
  /** Where the output written so far ends, in characters since the run's start. */
  end: number;
  footer: string | null;
}

/** ANSI colours from the design tokens, so programs' coloured output matches the app. */
function theme(host: HTMLElement) {
  const token = (name: string) => getComputedStyle(host).getPropertyValue(name).trim();
  const style = getComputedStyle(host);
  return {
    background: style.backgroundColor,
    foreground: style.color,
    cursor: style.backgroundColor,
    selectionBackground: token("--color-accent-a28"),
    black: token("--color-drop"),
    red: token("--color-danger-2"),
    green: token("--color-ok"),
    yellow: token("--pill-warn-corner"),
    blue: token("--color-syntax-function"),
    magenta: token("--color-syntax-purple"),
    cyan: token("--color-file-json"),
    white: token("--color-body-soft"),
    brightBlack: token("--color-muted-2"),
    brightRed: token("--color-danger-2"),
    brightGreen: token("--color-ok-2"),
    brightYellow: token("--color-syntax-decorator"),
    brightBlue: token("--color-syntax-function"),
    brightMagenta: token("--color-syntax-purple"),
    brightCyan: token("--color-file-json"),
    brightWhite: token("--color-text"),
  };
}

/** SGR colour for our own lines (the command and the footer), from the ANSI palette above. */
const SGR: Record<LineTone, string> = { muted: "90", ok: "32", danger: "91" };
const paint = (text: string, tone: LineTone) => `\x1b[${SGR[tone]}m${text}\x1b[0m`;

/**
 * A run's output in xterm.js: colours, carriage returns (progress bars) and long lines behave
 * as on the PC. Read only: programs get no input from the phone. The output is passed in whole;
 * only what is new since the last render is written, unless it no longer follows on (another
 * run, Clear, or a gap filled in), when it starts over.
 */
export function Terminal({ resetKey, command, output, earlier = false, footer = null, label, className }: TerminalProps) {
  const host = useRef<HTMLDivElement>(null);
  const term = useRef<{ xterm: XTerm; fit: FitAddon } | null>(null);
  const written = useRef<Written | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let disposed = false;
    let observer: ResizeObserver | null = null;
    void (async () => {
      // Loaded here, not at the top: xterm needs a browser, and the page is also pre-rendered.
      const [{ Terminal: XTermClass }, { FitAddon: Fit }] = await Promise.all([
        import("@xterm/xterm"), import("@xterm/addon-fit"),
      ]);
      await document.fonts?.ready;
      const el = host.current;
      if (disposed || !el) return;
      const style = getComputedStyle(el);
      const xterm = new XTermClass({
        convertEol: true,
        disableStdin: true,
        cursorBlink: false,
        cursorInactiveStyle: "none",
        fontFamily: style.fontFamily,
        fontSize: Number.parseFloat(style.fontSize) || 12,
        lineHeight: 1.45,
        scrollback: 10_000,
        theme: theme(el),
      });
      const fit = new Fit();
      xterm.loadAddon(fit);
      xterm.open(el);
      xterm.write("\x1b[?25l");                        // no cursor: nothing is typed here
      fit.fit();
      observer = new ResizeObserver(() => fit.fit());
      observer.observe(el);
      term.current = { xterm, fit };
      setReady(true);
    })();
    return () => {
      disposed = true;
      observer?.disconnect();
      term.current?.xterm.dispose();
      term.current = null;
      written.current = null;
    };
  }, []);

  useEffect(() => {
    const xterm = term.current?.xterm;
    if (!ready || !xterm) return;
    const end = output.at + output.text.length;
    const footerText = footer?.text ?? null;
    const was = written.current;
    const same = was !== null && was.key === resetKey && was.command === command && output.at <= was.end;
    if (same && end === was.end && was.footer === footerText) return;          // nothing new
    const follows = same && was.footer === null && end >= was.end;

    let text = "";
    if (follows) {
      text = output.text.slice(was.end - output.at);
    } else {
      xterm.reset();
      xterm.write("\x1b[?25l");
      if (command) text += `${paint("$", "muted")} ${command}\n`;
      if (earlier) text += `${paint("… earlier output not kept", "muted")}\n`;
      text += output.text;
    }
    if (footer) {
      const lastLine = (output.text || "\n").endsWith("\n") ? "" : "\n";
      text += `${lastLine}${paint(footer.text, footer.tone)}\n`;
    }
    xterm.write(text);
    written.current = { key: resetKey, command, end, footer: footerText };
  }, [ready, resetKey, command, output, earlier, footer]);

  return <div ref={host} className={cx(styles.terminal, className)} role="log" aria-label={label} />;
}
