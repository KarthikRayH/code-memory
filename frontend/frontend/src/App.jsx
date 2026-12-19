import { lazy, Suspense, useEffect, useState } from "react";
import { Theme } from "@astryxdesign/core/theme";
import { neutralTheme } from "@astryxdesign/theme-neutral/built";
import { Spinner } from "@astryxdesign/core/Spinner";
import {
  ArrowUpRight,
  BookOpen,
  Boxes,
  Check,
  ChevronRight,
  CircleAlert,
  FileCode2,
  GitCommitHorizontal,
  KeyRound,
  MessageSquare,
  Moon,
  Network,
  PanelLeft,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Sun,
  X,
} from "lucide-react";
import { connect, getJobStatus, ingestRepo, listRepos, live, readKey, saveKey } from "./api.js";
import { demo, exampleAnswer, samples } from "./demo.js";
import { RepoIcon } from "./components/Marks.jsx";
import AskTab from "./components/AskTab.jsx";

const Button = lazy(() => import("@astryxdesign/core/Button").then((m) => ({ default: m.Button })));
const ProgressBar = lazy(() =>
  import("@astryxdesign/core/ProgressBar").then((m) => ({ default: m.ProgressBar })),
);
const ChangesTab = lazy(() => import("./components/ChangesTab.jsx"));
const ImpactTab = lazy(() => import("./components/ImpactTab.jsx"));
const ConnectDialog = lazy(() =>
  import("./components/Dialogs.jsx").then((m) => ({ default: m.ConnectDialog })),
);
const IndexDialog = lazy(() => import("./components/Dialogs.jsx").then((m) => ({ default: m.IndexDialog })));

const tabs = [
  ["Ask", Sparkles],
  ["Changes", GitCommitHorizontal],
  ["Impact", Network],
];
const narrow = window.matchMedia("(max-width: 850px)");

export default function App() {
  const [mode, setMode] = useState(() => (localStorage.getItem("cm_theme") === "dark" ? "dark" : "light"));
  const [session, setSession] = useState(() => (readKey() ? null : { sample: true, repos: samples }));
  const [login, setLogin] = useState(null);

  useEffect(() => {
    const key = readKey();
    if (!key) return;
    let active = true;
    connect(key)
      .then((repos) => {
        if (!active) return;
        saveKey(key);
        setSession({ repos });
      })
      .catch((error) => {
        if (!active) return;
        setSession({ sample: true, repos: samples });
        setLogin({ error: error.message });
      });
    return () => {
      active = false;
    };
  }, []);

  function switchSession(key, repos) {
    saveKey(key);
    setSession(key ? { repos, id: Date.now() } : { sample: true, repos: samples });
    setLogin(null);
  }

  function toggleMode() {
    const next = mode === "dark" ? "light" : "dark";
    localStorage.setItem("cm_theme", next);
    setMode(next);
  }

  return (
    <Theme theme={neutralTheme} mode={mode}>
      {session ? (
        <Workspace
          key={session.id ?? String(session.sample)}
          initial={session}
          mode={mode}
          toggleMode={toggleMode}
          openConnection={() => setLogin({})}
        />
      ) : (
        <div className="center-state">
          <Spinner label="Connecting to Code Memory" />
        </div>
      )}
      <Suspense fallback={<Spinner label="Opening connection settings…" />}>
        {login && (
          <ConnectDialog
            initialError={login.error}
            sample={session.sample}
            onClose={() => setLogin(null)}
            onConnect={switchSession}
          />
        )}
      </Suspense>
    </Theme>
  );
}

function Workspace({ initial, mode, toggleMode, openConnection }) {
  const { sample } = initial;
  const api = sample ? demo : live;
  const [repos, setRepos] = useState(initial.repos);
  const [selected, setSelected] = useState(repos[0]?._id);
  const repo = repos.find((r) => r._id === selected) || repos[0];
  const [tab, setTab] = useState("Ask");
  const [sidebar, setSidebar] = useState(!narrow.matches);
  const [search, setSearch] = useState(null);
  const [history, setHistory] = useState(() =>
    sample
      ? [
          [0, 1],
          [1, 1],
          [3, 0],
        ].map(([i, t]) => ({
          repoId: samples[i]._id,
          ...exampleAnswer(samples[i], samples[i].topics[t][0]),
        }))
      : [],
  );
  const [answer, setAnswer] = useState(null);
  const [selection, setSelection] = useState(0);
  const [trace, setTrace] = useState("");
  const [showIndex, setShowIndex] = useState(false);
  const [inline, setInline] = useState(false);
  const [job, setJob] = useState(null);
  const [error, setError] = useState("");
  const busy = !!job && !["completed", "failed", "paused"].includes(job.state);

  useEffect(() => {
    function resize() {
      setSidebar(!narrow.matches);
    }
    function keyboard(e) {
      if (document.querySelector("dialog[open]")) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSidebar(true);
        setSearch("");
      }
      if (e.key === "Escape") {
        setSearch(null);
        if (narrow.matches) setSidebar(false);
      }
    }
    narrow.addEventListener("change", resize);
    window.addEventListener("keydown", keyboard);
    return () => {
      narrow.removeEventListener("change", resize);
      window.removeEventListener("keydown", keyboard);
    };
  }, []);

  function choose(id, recent = null) {
    setSelection((n) => n + 1);
    setSelected(id);
    setTab("Ask");
    setAnswer(recent);
    setTrace("");
    setSearch(null);
    if (narrow.matches) setSidebar(false);
  }

  function remember(result) {
    const entry = { ...result, repoId: repo._id };
    setAnswer((current) => (result.feedback && current?.queryLogId !== result.queryLogId ? current : entry));
    setHistory((old) =>
      [entry, ...old.filter((a) => a.repoId !== entry.repoId || a.question !== entry.question)].slice(0, 16),
    );
  }

  async function refresh() {
    try {
      setError("");
      setRepos(await listRepos());
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    if (!job?.jobId || ["failed", "completed", "paused"].includes(job.state)) return;
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const status = await getJobStatus(job.jobId);
        if (!active) return;
        if (["completed", "failed"].includes(status.state)) {
          await refresh();
          if (!active) return;
          if (status.result?.repoId) choose(status.result.repoId);
        }
        setJob(status);
      } catch (err) {
        if (active) setJob({ ...job, state: "paused", failedReason: err.message });
      }
    }, 2400);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [job]);

  async function startIndex(url, sync) {
    setShowIndex(false);
    setInline(sync);
    setError("");
    setJob({ state: sync ? "indexing" : "starting", repoUrl: url });
    try {
      const result = await ingestRepo(url, sync);
      if (result.jobId) setJob({ ...result, state: "queued" });
      else {
        await refresh();
        choose(result.repo._id);
        setJob({ state: "completed", repoUrl: url });
      }
    } catch (err) {
      setJob({ state: "failed", repoUrl: url, failedReason: err.message });
      await refresh();
    }
  }

  function openIndex(resync = false) {
    if (narrow.matches) setSidebar(false);
    if (sample) openConnection();
    else setShowIndex(resync ? repo.repoUrl : true);
  }
  function viewImpact(path) {
    setTrace(path);
    setTab("Impact");
  }
  const filtered = repos.filter((r) => r.name.toLowerCase().includes(search?.toLowerCase() || ""));
  const dark = mode === "dark";
  const mobileOpen = sidebar && narrow.matches;
  return (
    <div className={"shell" + (sidebar ? " expanded" : "")}>
      {sidebar && (
        <>
          <button
            className="scrim"
            tabIndex={-1}
            aria-label="Close navigation"
            onClick={() => setSidebar(false)}
          />
          <aside className="sidebar">
            <div className="brand">
              <img src="/favicon.svg" width="34" height="34" alt="" />
              Code Memory
              <button
                autoFocus={narrow.matches}
                className="icon mobile-close"
                aria-label="Close sidebar"
                onClick={() => setSidebar(false)}
              >
                <X />
              </button>
            </div>
            <button className="add-repo" disabled={busy} onClick={() => openIndex()}>
              <Plus size={18} />
              Add repository
            </button>
            <div className="sidebar-scroll">
              <div className="side-title">
                Repositories
                <button
                  className="icon"
                  aria-label="Search repositories"
                  title="Search repositories (⌘/Ctrl K)"
                  onClick={() => setSearch(search === null ? "" : null)}
                >
                  {search === null ? <Search /> : <X />}
                </button>
              </div>
              {search !== null && (
                <input
                  autoFocus
                  className="input side-search"
                  aria-label="Filter repositories"
                  placeholder="Filter repositories…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              )}
              <nav aria-label="Repositories">
                {filtered.map((r) => (
                  <button
                    key={r._id}
                    className="repo-row"
                    title={r.name}
                    aria-current={repo?._id === r._id}
                    onClick={() => choose(r._id)}
                  >
                    <RepoIcon name={r.name} />
                    <span className="truncate">{r.name}</span>
                    <span className={"dot " + r.status} title={r.status} />
                  </button>
                ))}
                {!filtered.length && (
                  <p className="note">
                    {repos.length ? "No matching repositories." : "No repositories yet."}
                  </p>
                )}
              </nav>
              <div className="side-title recent">
                Recent questions
                {history.length > 0 && (
                  <button
                    className="icon"
                    title="Clear recent questions"
                    aria-label="Clear recent questions"
                    onClick={() => setHistory([])}
                  >
                    <X />
                  </button>
                )}
              </div>
              {history
                .filter((h) => repos.some((r) => r._id === h.repoId))
                .map((h) => (
                  <button
                    className="recent-row"
                    key={h.repoId + h.question}
                    onClick={() => choose(h.repoId, h)}
                    title={h.question}
                  >
                    <MessageSquare size={15} />
                    <span className="truncate">{h.question}</span>
                  </button>
                ))}
              {!history.length && <p className="note">Your questions will appear here.</p>}
            </div>
            <button className="connection" onClick={openConnection}>
              <span className="key-box">
                <KeyRound size={18} />
              </span>
              <span>
                <strong>{sample ? "Demo mode" : "API connected"}</strong>
                <small>{sample ? "Connect API" : "Manage connection"}</small>
              </span>
              <ChevronRight size={16} />
            </button>
          </aside>
        </>
      )}
      <main className="main" inert={mobileOpen}>
        <header>
          <div className="toolbar">
            <button
              aria-label="Toggle sidebar"
              className="icon"
              aria-expanded={sidebar}
              onClick={() => setSidebar(!sidebar)}
            >
              <PanelLeft size={19} />
            </button>
            <span className="divider" />
            {repo ? (
              <>
                <RepoIcon size={22} name={repo.name} />
                <a
                  href={repo.repoUrl}
                  target="_blank"
                  rel="noreferrer"
                  title="Open repository on GitHub"
                  className="repo-link truncate"
                >
                  {repo.name}
                  <ArrowUpRight size={14} />
                </a>
                <span className={"badge " + repo.status}>
                  <span className={"dot " + repo.status} />
                  {sample && !sidebar ? "Demo" : repo.status === "ready" ? "Indexed" : repo.status}
                </span>
              </>
            ) : (
              <strong>Repositories</strong>
            )}
            <div className="toolbar-actions">
              {sample ? (
                <button className="connect-action" onClick={openConnection}>
                  <KeyRound size={15} />
                  Connect API
                </button>
              ) : (
                <button
                  className="connect-action sync-action"
                  aria-label={repo ? "Re-sync" : "Refresh"}
                  onClick={() => (repo ? openIndex(true) : refresh())}
                  disabled={busy}
                >
                  <RefreshCw size={15} />
                  <span>{repo ? "Re-sync" : "Refresh"}</span>
                </button>
              )}
              <span className="divider" />
              <button
                className="icon"
                title={"Switch to " + (dark ? "light" : "dark") + " mode"}
                aria-label="Toggle theme"
                onClick={toggleMode}
              >
                {dark ? <Sun size={19} /> : <Moon size={19} />}
              </button>
            </div>
          </div>
          {repo && (
            <div className="subbar">
              <nav className="tabs" aria-label="Repository tools">
                {tabs.map(([name, Icon]) => (
                  <button
                    key={name}
                    aria-current={tab === name ? "page" : undefined}
                    onClick={() => setTab(name)}
                  >
                    <Icon size={17} />
                    {name}
                  </button>
                ))}
              </nav>
              <div className="metrics">
                {[
                  [FileCode2, "totalFiles", "files"],
                  [Boxes, "totalChunks", "chunks"],
                  [GitCommitHorizontal, "totalCommits", "commits"],
                ].map(([Icon, field, label]) => (
                  <span key={field}>
                    <Icon size={15} />
                    {(repo.stats?.[field] ?? 0).toLocaleString("en-US")} {label}
                  </span>
                ))}
              </div>
            </div>
          )}
        </header>
        {error && (
          <div className="notice" role="alert">
            <CircleAlert size={16} />
            {error}
            <button className="text-btn" onClick={refresh}>
              Retry
            </button>
          </div>
        )}
        {job && (
          <div className="job" role="status">
            {busy ? (
              <Suspense fallback="Starting…">
                <ProgressBar
                  label={"Indexing " + job.repoUrl.split("/").filter(Boolean).pop() + " · " + job.state}
                  value={job.progress || 0}
                  isIndeterminate={!job.progress}
                  hasValueLabel={!!job.progress}
                />
              </Suspense>
            ) : (
              <div className="row">
                {job.state === "completed" ? (
                  <>
                    <Check size={17} />
                    Index updated
                  </>
                ) : (
                  <>
                    <CircleAlert size={17} />
                    {job.failedReason}
                  </>
                )}
                {job.state === "paused" && (
                  <button className="text-btn" onClick={() => setJob({ ...job, state: "checking" })}>
                    Resume tracking
                  </button>
                )}
                {job.state === "failed" && (
                  <button className="text-btn" onClick={() => setShowIndex(job.repoUrl)}>
                    Retry
                  </button>
                )}
                <button className="icon push" aria-label="Dismiss" onClick={() => setJob(null)}>
                  <X size={17} />
                </button>
              </div>
            )}
          </div>
        )}
        {!repo || repo.status !== "ready" ? (
          <div className="center-state">
            <BookOpen size={32} />
            <h1>{repo ? "Repository " + repo.status : "Add your first repository"}</h1>
            <p>
              {repo
                ? repo.errorMessage || "Refresh the repository when indexing finishes."
                : "Index a GitHub project to start asking questions."}
            </p>
            <Suspense fallback={<Spinner />}>
              <Button
                label={!repo ? "Add repository" : repo.status === "failed" ? "Retry indexing" : "Refresh"}
                isDisabled={busy}
                onClick={() => (!repo || repo.status === "failed" ? openIndex(!!repo) : refresh())}
              />
            </Suspense>
          </div>
        ) : (
          <div key={repo._id + ":" + selection} className="workspace">
            {tab === "Ask" && (
              <AskTab
                repos={repos}
                choose={choose}
                repo={repo}
                api={api}
                answer={answer}
                remember={remember}
                reset={() => setAnswer(null)}
                viewImpact={viewImpact}
              />
            )}
            <Suspense
              fallback={
                <div className="center-state">
                  <Spinner label="Loading tool…" />
                </div>
              }
            >
              {tab === "Changes" && <ChangesTab repo={repo} api={api} viewImpact={viewImpact} />}
              {tab === "Impact" && <ImpactTab repo={repo} api={api} initialPath={trace} />}
            </Suspense>
          </div>
        )}
      </main>
      <Suspense fallback={<Spinner label="Opening repository settings…" />}>
        {showIndex && (
          <IndexDialog
            url={showIndex === true ? "" : showIndex}
            inline={inline}
            onClose={() => setShowIndex(false)}
            onSubmit={startIndex}
          />
        )}
      </Suspense>
    </div>
  );
}
