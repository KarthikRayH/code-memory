import { useEffect, useRef, useState } from "react";
import { Button } from "@astryxdesign/core/Button";
import { Switch } from "@astryxdesign/core/Switch";
import { X } from "lucide-react";
import { connect, readKey } from "../api";

function Modal({ title, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    dialog.querySelector(".input:not([readonly])")?.focus();
    return () => dialog.close();
  }, []);
  return (
    <dialog className="modal" ref={ref} aria-labelledby="dialog-title" onCancel={onClose}>
      <div className="row">
        <h2 id="dialog-title">{title}</h2>
        <button className="icon push" onClick={onClose} aria-label="Close dialog">
          <X size={18} />
        </button>
      </div>
      {children}
    </dialog>
  );
}

export function ConnectDialog({ sample, onConnect, onClose, initialError }) {
  const [key, setKey] = useState("");
  const [error, setError] = useState(initialError);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  useEffect(
    () => () => {
      pending.current = false;
    },
    [],
  );
  async function submit(e) {
    e.preventDefault();
    const value = key.trim() || readKey();
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const repos = await connect(value);
      if (pending.current) onConnect(value, repos);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal title={sample ? "Connect your API" : "API connection"} onClose={onClose}>
      <form className="vstack" onSubmit={submit}>
        <p>
          {sample
            ? "You’re exploring sample data. Connect to your Code Memory backend to index a GitHub repository and ask your own questions."
            : "Your key is saved in this tab. Disconnect to remove it and return to sample data."}
        </p>
        <label>
          Code Memory API key
          <input
            type="password"
            autoComplete="off"
            className="input"
            value={key}
            placeholder={readKey() ? "Use saved key" : "Enter your API key"}
            onChange={(e) => setKey(e.target.value)}
          />
        </label>
        <p className="note">Use API_KEY from backend/.env. Keep your Gemini key on the server.</p>
        {error && (
          <p role="alert" className="notice">
            {error}
          </p>
        )}
        <div className="actions">
          {readKey() && (
            <Button variant="ghost" label="Disconnect" isDisabled={busy} onClick={() => onConnect("")} />
          )}
          <Button
            type="submit"
            className="primary"
            isDisabled={!key.trim() && !readKey()}
            isLoading={busy}
            label={sample ? "Connect" : "Reconnect"}
          />
        </div>
      </form>
    </Modal>
  );
}

export function IndexDialog({ url, inline, onSubmit, onClose }) {
  const [input, setInput] = useState(url);
  const [sync, setSync] = useState(inline);
  const [error, setError] = useState("");
  function submit(e) {
    e.preventDefault();
    const value = input.trim().replace(/\/$/, "");
    if (!/^https:\/\/github\.com\/[\w-]+\/(?!\.{1,2}$)[\w.-]+$/.test(value)) {
      setError("Enter a GitHub repository URL without a branch, file or query.");
      return;
    }
    onSubmit(url || value, sync);
  }
  return (
    <Modal title={url ? "Re-sync repository" : "Add repository"} onClose={onClose}>
      <form className="vstack" onSubmit={submit}>
        <p>
          Index a public repository to explore its code and recent commits. The backend sends code and commit
          excerpts to Gemini.
        </p>
        <label>
          GitHub repository URL
          <input
            className="input"
            placeholder="https://github.com/owner/repo"
            value={input}
            readOnly={!!url}
            onChange={(e) => setInput(e.target.value)}
          />
        </label>
        <Switch
          label="Run inline"
          description="Use this if Redis or the worker is offline."
          value={sync}
          onChange={setSync}
        />
        {error && (
          <p role="alert" className="notice">
            {error}
          </p>
        )}
        <div className="actions">
          <Button label="Cancel" variant="ghost" onClick={onClose} />
          <Button
            className="primary"
            type="submit"
            label={url ? "Re-sync" : "Index repository"}
            isDisabled={!input.trim()}
          />
        </div>
      </form>
    </Modal>
  );
}
