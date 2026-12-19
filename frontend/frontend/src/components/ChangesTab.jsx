import { useEffect, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Spinner } from "@astryxdesign/core/Spinner";
import { ArrowUpRight, ChevronRight, GitCommitHorizontal, Network, RefreshCw } from "lucide-react";

export default function ChangesTab({ repo, api, viewImpact }) {
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState({ question: "" });
  const [results, setResults] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api
      .changes(repo, search.question)
      .then((data) => {
        if (active) setResults(data);
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [api, repo, search]);

  function run(question) {
    setResults(null);
    setError("");
    setSearch({ question });
  }
  const loading = !results && !error;
  return (
    <section className="tool-page">
      <h1>Changes</h1>
      <p>Explore recent commits or ask why something changed.</p>
      <form
        className="tool-form"
        onSubmit={(e) => {
          e.preventDefault();
          run(query.trim());
        }}
      >
        <input
          className="input"
          aria-label="Ask about changes"
          placeholder="What changed in the last release?"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <Button
          className="primary"
          type="submit"
          isLoading={loading}
          icon={query.trim() ? null : <RefreshCw size={15} />}
          label={query.trim() ? "Explain" : "Refresh"}
        />
      </form>
      {loading && <Spinner label="Loading changes…" />}
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      {results?.answer && (
        <div className="explanation">
          <strong>{search.question}</strong>
          <p className="prose">{results.answer}</p>
        </div>
      )}
      <div className="row">
        <h2>{repo.topics ? "Sample commits" : search.question ? "Related commits" : "Recent commits"}</h2>
        {search.question && (
          <button
            className="text-btn push"
            onClick={() => {
              setQuery("");
              run("");
            }}
          >
            Show recent
          </button>
        )}
      </div>
      {results?.commits?.length === 0 && <p>No commits indexed yet.</p>}
      {results?.commits?.map((c) => (
        <details className="commit" key={c.sha}>
          <summary>
            <GitCommitHorizontal size={20} />
            <span>
              <strong>{c.message.split("\n")[0]}</strong>
              <small>
                {c.author || "Unknown author"}
                {c.date &&
                  " · " +
                    new Date(c.date).toLocaleDateString(undefined, {
                      month: "short",
                      day: "numeric",
                      year: "numeric",
                    })}{" "}
                · {c.filesChanged?.length || 0} files
              </small>
            </span>
            <code className="sha">{c.sha.slice(0, 7)}</code>
            <ChevronRight size={16} />
          </summary>
          <div className="commit-body">
            {c.prDescription && <p className="prose">{c.prDescription}</p>}
            {!repo.topics && (
              <a
                className="text-btn"
                href={repo.repoUrl.replace(/\/$/, "").replace(/\.git$/, "") + "/commit/" + c.sha}
                target="_blank"
                rel="noreferrer"
              >
                View on GitHub <ArrowUpRight size={15} />
              </a>
            )}
            {c.filesChanged?.map((file, i) => (
              <div key={file.path + i} className="file-line">
                <code>{file.path}</code>
                <span className="delta push">
                  +{file.additions} <span>−{file.deletions}</span>
                </span>
                <button className="text-btn" onClick={() => viewImpact(file.path)}>
                  <Network size={14} />
                  Impact
                </button>
              </div>
            ))}
          </div>
        </details>
      ))}
    </section>
  );
}
