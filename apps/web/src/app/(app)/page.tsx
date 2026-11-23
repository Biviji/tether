"use client";

import { useEffect } from "react";
import { initToken } from "@/core/session/token";
import { AppShell } from "./_shell/AppShell";

/** The phone app: one page, views switch on the client (ADR 0002). */
export default function AppPage() {
  useEffect(() => {
    initToken();                     // once, before anything talks to the agent
  }, []);
  return <AppShell />;
}
