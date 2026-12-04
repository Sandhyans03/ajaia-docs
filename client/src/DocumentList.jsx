import { useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import { savesSettled } from './useAutosave.js';

const open = (id) => { window.location.hash = `#/doc/${id}`; };

function Section({ title, docs, empty }) {
  return (
    <section>
      <h2>{title}</h2>
      {docs.length === 0 ? (
        <p className="empty">{empty}</p>
      ) : (
        <ul className="doc-list">
          {docs.map((doc) => (
            <li key={doc.id}>
              <a href={`#/doc/${doc.id}`}>
                <span className="doc-title">{doc.title}</span>
                <span className="meta">
                  {doc.role === 'owner'
                    ? doc.shareCount > 0 && <span className="badge">Shared with {doc.shareCount}</span>
                    : <><span>From {doc.ownerName}</span><span className="badge">{doc.role === 'editor' ? 'Can edit' : 'View only'}</span></>}
                  <time>{new Date(doc.updatedAt).toLocaleString()}</time>
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function DocumentList() {
  const [docs, setDocs] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const fileInput = useRef(null);

  useEffect(() => {
    savesSettled().then(() => api('/docs')).then(setDocs, (e) => setError(e.message));
  }, []);

  async function run(request) {
    setBusy(true);
    setError('');
    try {
      open((await request()).id);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  function importFile(event) {
    const file = event.target.files[0];
    event.target.value = ''; // allow choosing the same file again
    if (!file) return;
    const body = new FormData();
    body.append('file', file);
    run(() => api('/import', { method: 'POST', body }));
  }

  return (
    <main className="list-page">
      <div className="actions">
        <button className="primary" disabled={busy} onClick={() => run(() => api('/docs', { method: 'POST', body: {} }))}>
          New document
        </button>
        <button disabled={busy} onClick={() => fileInput.current.click()}>Import file</button>
        <input ref={fileInput} type="file" accept=".txt,.md,.docx" onChange={importFile} hidden data-testid="file-input" />
        <small>Import creates a new document from .txt, .md or .docx (max 2 MB).</small>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      {!docs && !error && <p>Loading documents…</p>}
      {docs && (
        <>
          <Section title="My documents" docs={docs.owned} empty="No documents yet. Create one or import a file." />
          <Section title="Shared with me" docs={docs.shared} empty="Nothing has been shared with you yet." />
        </>
      )}
    </main>
  );
}
