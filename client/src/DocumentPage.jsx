import { useEffect, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { api } from './api.js';
import { savesSettled, useAutosave } from './useAutosave.js';
import Toolbar from './Toolbar.jsx';
import ShareDialog from './ShareDialog.jsx';

export default function DocumentPage({ id }) {
  const [doc, setDoc] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    savesSettled().then(() => api(`/docs/${id}`)).then(setDoc, (e) => setError(e.message));
  }, [id]);

  if (error) return <main className="status-page"><p className="error">{error}</p><a href="#/">Back to documents</a></main>;
  if (!doc) return <p className="status-page">Opening document…</p>;
  return <DocumentEditor doc={doc} />;
}

const STATUS_TEXT = {
  saved: 'All changes saved',
  pending: 'Unsaved changes',
  saving: 'Saving…',
  error: 'Not saved',
  conflict: 'Not saved',
  blocked: 'Not saved',
};

function DocumentEditor({ doc }) {
  const canEdit = doc.role !== 'viewer';
  const [title, setTitle] = useState(doc.title);
  const [sharing, setSharing] = useState(false);
  const [copyError, setCopyError] = useState('');
  const { status, message, version, queue, flush } = useAutosave(doc.id);
  if (version.current === 0) version.current = doc.version;

  const editor = useEditor({
    extensions: [StarterKit.configure({ heading: { levels: [1, 2, 3] }, link: { openOnClick: false } })],
    content: doc.content,
    editable: canEdit,
    editorProps: { attributes: { 'aria-label': 'Document content' } },
    onUpdate: ({ editor }) => queue({ content: editor.getHTML() }),
  });

  useEffect(() => {
    const onKeyDown = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        flush();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [flush]);

  function rename(value) {
    setTitle(value);
    if (value.trim()) queue({ title: value });
  }

  async function saveCopy() {
    try {
      const copy = await api('/docs', {
        method: 'POST',
        body: { title: `${title.trim() || doc.title} (my copy)`.slice(0, 120), content: editor.getHTML() },
      });
      window.location.hash = `#/doc/${copy.id}`;
    } catch (e) {
      setCopyError(e.message);
    }
  }

  async function remove() {
    if (!window.confirm(`Delete "${title}"? This cannot be undone.`)) return;
    try {
      await api(`/docs/${doc.id}`, { method: 'DELETE' });
      window.location.hash = '#/';
    } catch (e) {
      setCopyError(e.message);
    }
  }

  return (
    <main className="editor-page">
      <div className="doc-header">
        <a href="#/">← Documents</a>
        <input
          className="title-input"
          aria-label="Document title"
          value={title}
          maxLength={120}
          readOnly={!canEdit}
          onChange={(e) => rename(e.target.value)}
          onBlur={() => { if (!title.trim()) setTitle(doc.title), queue({ title: doc.title }); }}
        />
        <span className="badge">
          {doc.role === 'owner' ? 'Owner' : `${doc.role === 'editor' ? 'Can edit' : 'View only'} · from ${doc.ownerName}`}
        </span>
        {canEdit && <span className={`save-status ${status}`} role="status">{STATUS_TEXT[status]}</span>}
        {doc.role === 'owner' && (
          <>
            <button className="primary" onClick={() => setSharing(true)}>Share</button>
            <button onClick={remove}>Delete</button>
          </>
        )}
      </div>

      {(status === 'conflict' || status === 'blocked' || status === 'error') && (
        <div className="banner" role="alert">
          <span>{message}{status === 'error' ? ' Your edits are kept in this tab.' : ''}</span>
          {status !== 'error' && <button onClick={saveCopy}>Save my version as a copy</button>}
          {status === 'conflict' && <button onClick={() => window.location.reload()}>Load latest</button>}
        </div>
      )}
      {copyError && <p className="error" role="alert">{copyError}</p>}

      {canEdit && editor && <Toolbar editor={editor} />}
      <EditorContent editor={editor} className="paper" />
      {sharing && <ShareDialog docId={doc.id} onClose={() => setSharing(false)} />}
    </main>
  );
}
