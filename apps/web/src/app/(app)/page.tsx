"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { initToken } from "@/core/session/token";
import { hasMinor } from "@/core/socket/protocol";
import { Presence } from "@/components/Presence";
import { createStore, useStore } from "@/core/store/createStore";
import { fitToVisualViewport, isIosBrowserTab, markHomeScreenApp } from "@/core/viewport";
import { OfflineBanner } from "@/features/connection/components/OfflineBanner";
import { StatusPill } from "@/features/connection/components/StatusPill";
import { ConnectingScreen } from "@/features/connection/screens/ConnectingScreen";
import { NoComputerScreen } from "@/features/connection/screens/NoComputerScreen";
import { SplashScreen } from "@/features/connection/screens/SplashScreen";
import { onlyCAndCpp } from "@/features/editor/check";
import { findConflicts } from "@/features/editor/conflicts";
import { ConflictScreen } from "@/features/editor/screens/ConflictScreen";
import { EditorScreen } from "@/features/editor/screens/EditorScreen";
import { DrawerScreen } from "@/features/explorer/screens/DrawerScreen";
import { FilesScreen } from "@/features/explorer/screens/FilesScreen";
import { BranchesSheet } from "@/features/git/components/BranchesSheet";
import { ConfirmPushSheet } from "@/features/git/components/ConfirmPushSheet";
import { PushedCard } from "@/features/git/components/PushedCard";
import { CommitScreen } from "@/features/git/screens/CommitScreen";
import { DiffScreen } from "@/features/git/screens/DiffScreen";
import { HistoryScreen } from "@/features/git/screens/HistoryScreen";
import { GitScreen } from "@/features/git/screens/GitScreen";
import { InstallSheet } from "@/features/install/components/InstallSheet";
import { RunHistoryScreen } from "@/features/run/screens/RunHistoryScreen";
import { RunLiveScreen } from "@/features/run/screens/RunLiveScreen";
import { RunScreen } from "@/features/run/screens/RunScreen";
import { canRun } from "@/features/run/describe";
import { createInstallStore } from "@/features/install/store";
import { SearchScreen } from "@/features/search/screens/SearchScreen";
import { createSession, type Session } from "./_session/session";
import { AppShell } from "./_shell/AppShell";
import { showView } from "./_shell/navigation";

/** The running session lives outside React; the page starts it and subscribes to it. */
const running = createStore<{ session: Session | null }>({ session: null });

/** The phone app: one page, views switch on the client (ADR 0002). */
export default function AppPage() {
  const session = useStore(running, (s) => s.session);

  useEffect(() => {
    markHomeScreenApp();
    const stopFitting = fitToVisualViewport();
    const s = createSession(initToken());
    s.start();
    running.set({ session: s });
    const onVisibility = () => document.hidden && s.onHidden();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      s.stop();
      running.set({ session: null });
      stopFitting();
    };
  }, []);

  // Before the app has started; also what the static export ships, so it shows at once.
  if (!session) return <SplashScreen />;
  return <ConnectedApp session={session} />;
}

function ConnectedApp({ session }: { session: Session }) {
  const connection = useStore(session.connection.store);
  const filesStatus = useStore(session.explorer.store, (s) => s.status);
  const filesError = useStore(session.explorer.store, (s) => s.error);
  const current = useStore(session.sync.store, (s) => s.path);
  const text = useStore(session.sync.store, (s) => s.text);
  const conflictPath = useStore(session.conflict, (s) => s.path);
  // Only while the open file still has markers: fixed on the PC meanwhile, the editor is back.
  const showConflict = conflictPath !== null && conflictPath === current && findConflicts(text).length > 0;
  const root = useStore(session.explorer.store, (s) => s.root) ?? connection.root;
  const [drawer, setDrawer] = useState(false);
  const [searching, setSearching] = useState(false);
  const [diffPath, setDiffPath] = useState<string | null>(null);
  const closeDiff = useCallback(() => setDiffPath(null), []);
  const [committing, setCommitting] = useState(false);
  const closeCommit = useCallback(() => setCommitting(false), []);
  const [gitPanel, setGitPanel] = useState<"branches" | "history" | null>(null);
  // Branches stays mounted so its sheet can slide away; a new key per opening starts it empty.
  const [branchesKey, setBranchesKey] = useState(0);
  const closeGitPanel = useCallback(() => setGitPanel(null), []);
  const [liveRun, setLiveRun] = useState<string | null>(null);
  const closeLiveRun = useCallback(() => setLiveRun(null), []);
  const [runHistory, setRunHistory] = useState(false);
  const closeRunHistory = useCallback(() => setRunHistory(false), []);
  // Running code came in protocol 0.5; an older agent ignores run.* messages.
  const runOutdated = connection.protocol !== null && !hasMinor(connection.protocol, 5);
  // The syntax check came in 0.6 for C and C++, the other languages in 0.7: until the agent
  // says it has it, the editor doesn't ask.
  const protocol = connection.protocol;
  const check = useMemo(() => {
    if (protocol === null || !hasMinor(protocol, 6)) return null;
    return hasMinor(protocol, 7) ? session.check : onlyCAndCpp(session.check);
  }, [protocol, session.check]);
  const searchInput = useRef<HTMLInputElement>(null);
  const files = useStore(session.explorer.store, (s) => s.files);
  const openSearch = () => {
    // Render the field and focus it inside this tap: iOS only shows the keyboard then.
    flushSync(() => setSearching(true));
    searchInput.current?.focus();
  };
  const closeSearch = useCallback(() => setSearching(false), []);
  const [install] = useState(() => createInstallStore(isIosBrowserTab()));
  const offerInstall = useStore(install.store, (s) => s.offer);

  const { status } = connection;
  let takeover = null;
  if (status === "no-token" || status === "unauthorized" || status === "incompatible") {
    takeover = <NoComputerScreen reason={status} />;
  } else if (!connection.everConnected || (filesStatus !== "ready" && filesError === null)) {
    // First load: until the socket is open and the file list is in.
    takeover = (
      <ConnectingScreen
        socket={connection.everConnected ? "done" : "active"}
        files={filesStatus === "ready" ? "done" : connection.everConnected ? "active" : "pending"}
      />
    );
  }

  return (
    <>
      <AppShell
        status={<StatusPill status={status} />}
        takeover={takeover}
        banner={status === "offline" ? <OfflineBanner retryAt={connection.retryAt} onRetry={session.retry} /> : null}
        views={{
          files: (
            <>
              <FilesScreen
                explorer={session.explorer}
                current={current}
                onOpen={(path) => session.openFile(path)}
                onCreate={(folder) => session.createFile(folder)}
                onCreateFolder={() => session.createFolder()}
                onAction={session.fileAction}
                onSearch={openSearch}
              />
              <Presence value={searching}>
                {() => (
                  <SearchScreen
                    files={files}
                    inputRef={searchInput}
                    onOpen={(path) => {
                      closeSearch();
                      session.openFile(path);
                    }}
                    onCancel={closeSearch}
                  />
                )}
              </Presence>
            </>
          ),
          edit: (
            <>
              {showConflict && current ? (
                <ConflictScreen
                  path={current}
                  text={text}
                  online={status === "online"}
                  onKeep={session.resolveConflict}
                  onCompare={session.closeConflict}
                />
              ) : (
                <EditorScreen
                  sync={session.sync}
                  tabs={session.tabs}
                  online={status === "online"}
                  project={root}
                  onRename={session.renameFile}
                  onDelete={session.deleteFile}
                  onBrowse={() => showView("files")}
                  onSwitch={(path) => session.openFile(path)}
                  onCloseTab={session.closeTab}
                  onShowInTree={() => setDrawer(true)}
                  onRun={canRun(current) && !runOutdated ? session.runOpenFile : null}
                  onCheck={check}
                />
              )}
              <DrawerScreen
                explorer={session.explorer}
                open={drawer}
                current={current}
                onClose={() => setDrawer(false)}
                onOpen={(path) => session.openFile(path)}
                onCreate={() => session.createFile()}
                onCreateFolder={() => session.createFolder()}
                onAction={session.fileAction}
              />
            </>
          ),
          git: (
            <>
              <GitScreen
                git={session.git}
                online={status === "online"}
                onOpenDiff={setDiffPath}
                onCommit={() => setCommitting(true)}
                onBranches={() => {
                  setBranchesKey((key) => key + 1);
                  setGitPanel("branches");
                }}
                onHistory={() => setGitPanel("history")}
              />
              <Presence value={diffPath}>
                {(path) => <DiffScreen git={session.git} path={path} online={status === "online"} onClose={closeDiff} />}
              </Presence>
              <Presence value={committing}>
                {() => <CommitScreen git={session.git} online={status === "online"} onClose={closeCommit} />}
              </Presence>
              <Presence value={gitPanel === "history"}>{() => <HistoryScreen git={session.git} onClose={closeGitPanel} />}</Presence>
              {branchesKey > 0 && (
                <BranchesSheet
                  key={branchesKey}
                  git={session.git}
                  open={gitPanel === "branches"}
                  online={status === "online"}
                  onClose={closeGitPanel}
                />
              )}
              <ConfirmPushSheet git={session.git} />
              <PushedCard git={session.git} />
            </>
          ),
          run: (
            <>
              <RunScreen
                run={session.run}
                online={status === "online"}
                outdated={runOutdated}
                project={root}
                file={current}
                files={files}
                onHistory={() => setRunHistory(true)}
                onOpenAt={session.openAt}
              />
              <Presence value={runHistory}>
                {() => <RunHistoryScreen run={session.run} onOpen={setLiveRun} onClose={closeRunHistory} />}
              </Presence>
              <Presence value={liveRun}>
                {(id) => (
                  <RunLiveScreen run={session.run} id={id} online={status === "online"} onClose={closeLiveRun} onSwitch={setLiveRun} />
                )}
              </Presence>
            </>
          ),
        }}
      />
      {/* Only once the app is up, in a Safari tab (see features/install/store.ts). */}
      <InstallSheet open={offerInstall && !takeover && status === "online"} onLater={install.later} onDone={install.done} />
    </>
  );
}
