import { useEffect, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Spinner } from "@astryxdesign/core/Spinner";
import { ArrowUpRight, FileCode2, Network } from "lucide-react";

export default function ImpactTab({ repo, api, initialPath }) {
  const [path, setPath] = useState(initialPath);
  const [request, setRequest] = useState({ path: initialPath });
  const [files, setFiles] = useState([]);
  const [impact, setImpact] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    if (request.path) {
      api
        .impact(repo, request.path)
        .then((data) => {
          if (active) setImpact(data);
        })
        .catch((err) => {
          if (active) setError(err.message);
        });
    } else {
      const timer = setTimeout(() => {
        api
          .files(repo, path.trim())
          .then((data) => {
            if (active) setFiles(data.files);
          })
          .catch((err) => {
            if (active) setError(err.message);
          });
      }, 220);
      return () => {
        active = false;
        clearTimeout(timer);
      };
    }
    return () => {
      active = false;
    };
  }, [repo, api, path, request]);

  function change(value, submit = false) {
    setPath(value);
    setError("");
    setFiles(null);
    setImpact(null);
    setRequest({ path: submit ? value.trim() : "" });
  }
  const busy = !!request.path && !impact && !error;
  function fileRow(file, via) {
    return (
      <button className="file-line" key={file} onClick={() => change(file, true)}>
        <FileCode2 size={16} />
        <code>
          {file}
          {via && <small>via {via}</small>}
        </code>
        <ArrowUpRight size={16} className="push" />
      </button>
    );
  }
  return (
    <section className="tool-page">
      <h1>File impact</h1>
      <p>Find files that depend on a module through relative imports.</p>
      <form
        className="tool-form"
        onSubmit={(e) => {
          e.preventDefault();
          change(path, true);
        }}
      >
        <input
          className="input"
          type="search"
          aria-label="File path"
          placeholder="Search indexed files or paste a path…"
          value={path}
          onChange={(e) => change(e.target.value)}
        />
        <Button
          className="primary"
          label="Check impact"
          type="submit"
          isDisabled={!path.trim()}
          isLoading={busy}
        />
      </form>
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      {request.path && (
        <button className="text-btn" onClick={() => change("")}>
          Browse files
        </button>
      )}
      {busy && <Spinner label="Tracing dependencies…" />}
      {!request.path && !error && (
        <>
          <h2>{repo.topics ? "Sample files" : "Indexed files"}</h2>
          {!files ? (
            <Spinner label="Finding files…" />
          ) : files.length ? (
            <div className="files">{files.map((f) => fileRow(f))}</div>
          ) : (
            <p>No matching files.</p>
          )}
        </>
      )}
      {impact && (
        <>
          <div className="explanation">
            <div className="row">
              <Network size={18} />
              <strong>
                {impact.totalImpacted} dependent {impact.totalImpacted === 1 ? "file" : "files"}
              </strong>
            </div>
            <code>{impact.targetFile}</code>
            {impact.exports?.length > 0 && <p className="note">Exports · {impact.exports.join(", ")}</p>}
          </div>
          <h2>Direct dependents ({impact.directDependents.length})</h2>
          {impact.directDependents.length ? (
            <div className="files">{impact.directDependents.map((f) => fileRow(f))}</div>
          ) : (
            <p>No direct imports found in this index.</p>
          )}
          {impact.transitiveDependents.length > 0 && (
            <>
              <h2>Indirect dependents ({impact.transitiveDependents.length})</h2>
              <div className="files">{impact.transitiveDependents.map((f) => fileRow(f.path, f.via))}</div>
            </>
          )}
        </>
      )}
    </section>
  );
}
