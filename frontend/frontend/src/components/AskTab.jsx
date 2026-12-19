import { useEffect, useRef, useState } from "react";
import { Spinner } from "@astryxdesign/core/Spinner";
import {
  ArrowUp,
  ArrowUpRight,
  Check,
  ChevronDown,
  Copy,
  Database,
  FileCode2,
  Layers,
  Network,
  Plus,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Waypoints,
  Braces,
  CornerDownLeft,
} from "lucide-react";
import { CodeStack } from "./Marks";

const examples = [
  "How is this project structured?",
  "Where is configuration loaded?",
  "How are requests handled?",
];
const icons = [Waypoints, Database, Braces];

function Citation({ citation, repo, api, viewImpact }) {
  const { chunkId, filePath, startLine, endLine } = citation;
  const [expanded, setExpanded] = useState(false);
  const [content, setContent] = useState(null);
  const [error, setError] = useState("");
  const url =
    repo.repoUrl.replace(/\/$/, "").replace(/\.git$/, "") +
    "/blob/" +
    encodeURIComponent(repo.lastIndexedCommit || repo.defaultBranch || "HEAD") +
    "/" +
    filePath.split("/").map(encodeURIComponent).join("/") +
    "#L" +
    startLine +
    "-L" +
    endLine;
  const label = filePath + ":" + startLine + "–" + endLine;
  async function preview() {
    setExpanded(!expanded);
    if (expanded || content !== null) return;
    setError("");
    try {
      const data = await api.source(repo, chunkId);
      setContent(data.content);
    } catch (err) {
      setError(err.message);
    }
  }
  return (
    <div className="citation">
      <div className="file-line">
        <FileCode2 size={16} />
        {chunkId ? (
          <button className="path" aria-expanded={expanded} onClick={preview} title="Show indexed source">
            <code>{label}</code>
            <ChevronDown size={14} />
          </button>
        ) : (
          <code>{label}</code>
        )}
        {!repo.topics && (
          <a aria-label={"Open " + filePath + " on GitHub"} href={url} target="_blank" rel="noreferrer">
            <ArrowUpRight size={16} />
          </a>
        )}
        <button
          className="text-btn push"
          aria-label={"Check impact of " + filePath}
          onClick={() => viewImpact(filePath)}
        >
          <Network size={14} /> Impact
        </button>
      </div>
      {expanded && (
        <div className="source-view">
          {error ? (
            <span role="alert">{error}</span>
          ) : content === null ? (
            <Spinner label="Loading source…" />
          ) : (
            <pre role="region" aria-label="Indexed source code" tabIndex={0}>
              {content.split("\n").map((line, i) => (
                <code key={i}>
                  <span aria-hidden="true">{startLine + i}</span>
                  {line}
                  {"\n"}
                </code>
              ))}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}

function Answer({ answer, repo, api, viewImpact, remember }) {
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [sending, setSending] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(answer.answer);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Clipboard unavailable. Select the answer to copy it.");
    }
  }
  async function rate(feedback) {
    setSending(true);
    setError("");
    try {
      await api.feedback(answer.queryLogId, feedback);
      remember({ ...answer, feedback });
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }
  return (
    <article className="answer">
      <h1>{answer.question}</h1>
      <div className="row answer-by">
        <Sparkles size={17} />
        {answer.sample ? "Sample answer" : "Code Memory"}
        <button
          className="icon push"
          title="Copy answer"
          aria-label={copied ? "Copied" : "Copy answer"}
          onClick={copy}
        >
          {copied ? <Check /> : <Copy />}
        </button>
      </div>
      <p className="prose">{answer.answer}</p>
      {!!answer.citations?.length && (
        <>
          <h2 className="source-title">{answer.sample ? "Sample sources" : "Sources"}</h2>
          <div className="files">
            {answer.citations.map((citation, index) => (
              <Citation key={citation.chunkId || index} {...{ citation, repo, api, viewImpact }} />
            ))}
          </div>
        </>
      )}
      <div className="row note feedback">
        {!answer.sample && (
          <span>
            {answer.latencyMs} ms · {answer.searchMode}
            {answer.cached && " · cached"}
          </span>
        )}
        {answer.queryLogId && (
          <div className="row push">
            {answer.feedback ? (
              "Feedback saved"
            ) : (
              <>
                Helpful?
                <button
                  className="icon"
                  aria-label="Helpful"
                  disabled={sending}
                  onClick={() => rate("helpful")}
                >
                  <ThumbsUp />
                </button>
                <button
                  className="icon"
                  aria-label="Unhelpful"
                  disabled={sending}
                  onClick={() => rate("unhelpful")}
                >
                  <ThumbsDown />
                </button>
              </>
            )}
          </div>
        )}
      </div>
      {error && (
        <p role="alert" className="notice">
          {error}
        </p>
      )}
    </article>
  );
}

export default function AskTab({ repo, api, answer, reset, remember, viewImpact, repos, choose }) {
  const [question, setQuestion] = useState("");
  const [topK, setTopK] = useState(5);
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const input = useRef(null);
  const request = useRef(0);
  const prompts = repo.topics?.map((t) => t[0]) || examples;
  const welcome = !answer && !pending;

  useEffect(() => {
    function focus(e) {
      if (
        e.key === "/" &&
        !e.ctrlKey &&
        !e.metaKey &&
        !document.querySelector("dialog[open]") &&
        !e.target.closest("input,textarea,select,[contenteditable]")
      ) {
        e.preventDefault();
        input.current?.focus();
      }
    }
    window.addEventListener("keydown", focus);
    return () => {
      window.removeEventListener("keydown", focus);
      request.current += 1;
    };
  }, []);

  async function ask(value) {
    const text = value.trim();
    if (pending) return;
    if (!text) return setError("Enter a question or choose a suggestion.");
    if (text.length < 3) return setError("Enter at least three characters.");
    const id = ++request.current;
    setPending(text);
    setError("");
    try {
      const result = await api.ask(repo, text, topK);
      if (id !== request.current) return;
      remember({ ...result, question: text });
      setQuestion("");
    } catch (err) {
      setError(err.message);
      setQuestion(text);
    } finally {
      if (id === request.current) setPending("");
    }
  }

  function newQuestion() {
    request.current += 1;
    setPending("");
    setQuestion("");
    setError("");
    reset();
    input.current.focus();
  }

  return (
    <section className={"ask " + (welcome ? "welcome" : "reading")}>
      {welcome ? (
        <div className="intro">
          <CodeStack />
          <h1>Ask your codebase</h1>
          <p>Get answers grounded in your code, with file and line references.</p>
        </div>
      ) : (
        <div className="result" aria-live="polite">
          <button className="text-btn" onClick={newQuestion}>
            <Plus size={16} />
            New question
          </button>
          {pending ? (
            <>
              <h1>{pending}</h1>
              <Spinner label="Searching the index…" />
            </>
          ) : (
            <Answer key={answer.question} {...{ answer, repo, api, viewImpact, remember }} />
          )}
        </div>
      )}
      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          ask(question);
        }}
      >
        <textarea
          ref={input}
          aria-label="Ask a question"
          rows={2}
          value={question}
          disabled={!!pending}
          placeholder={welcome ? "Ask anything about " + repo.name + "…" : "Ask another question…"}
          onChange={(e) => {
            setQuestion(e.target.value);
            setError("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              ask(question);
            }
          }}
        />
        <div className="composer-bar">
          <label className="select-chip">
            <Layers size={15} />
            <span className="truncate">{repo.name}</span>
            <ChevronDown size={14} />
            <select
              value={repo._id}
              aria-label="Question repository"
              onChange={(e) => choose(e.target.value)}
            >
              {repos.map((r) => (
                <option key={r._id} value={r._id}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
          {!repo.topics && (
            <label className="select-chip sources">
              {topK} sources
              <ChevronDown size={14} />
              <select
                aria-label="Maximum sources"
                value={topK}
                onChange={(e) => setTopK(Number(e.target.value))}
              >
                {[3, 5, 10, 15].map((n) => (
                  <option key={n} value={n}>
                    {n} sources
                  </option>
                ))}
              </select>
            </label>
          )}
          <span className="enter-hint">
            Press <CornerDownLeft size={13} /> to send
          </span>
          <button
            type="submit"
            className="send"
            aria-label="Send question"
            disabled={!!pending}
            title="Enter to send, Shift + Enter for a new line"
            onClick={() => input.current.focus()}
          >
            <ArrowUp size={21} strokeWidth={2.3} />
          </button>
        </div>
      </form>
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      {(welcome || (answer?.sample && !answer.citations.length && !pending)) && (
        <div className="suggestions">
          {prompts.map((text, i) => {
            const Icon = icons[i];
            return (
              <button key={text} onClick={() => ask(text)}>
                <span className="suggestion-top">
                  <span className={"swatch tint" + i}>
                    <Icon size={17} />
                  </span>
                  <ArrowUpRight size={16} />
                </span>
                <span>{text}</span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
