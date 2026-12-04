import { useEffect, useState } from 'react';
import { api } from './api.js';
import { savesSettled } from './useAutosave.js';
import Login from './Login.jsx';
import DocumentList from './DocumentList.jsx';
import DocumentPage from './DocumentPage.jsx';

const currentDocId = () => window.location.hash.match(/^#\/doc\/([\w-]+)$/)?.[1] ?? null;

export default function App() {
  const [user, setUser] = useState(undefined); // undefined = still checking
  const [docId, setDocId] = useState(currentDocId);

  useEffect(() => {
    api('/me').then(setUser, () => setUser(null));
    const onHashChange = () => setDocId(currentDocId());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  if (user === undefined) return <p className="status-page">Loading…</p>;
  if (user === null) return <Login onLogin={setUser} />;

  async function signOut() {
    window.location.hash = '';
    await new Promise((resolve) => setTimeout(resolve, 50)); // let the editor close and start its final save
    await savesSettled();
    await api('/logout', { method: 'POST' }).catch(() => {});
    setUser(null);
  }

  return (
    <>
      <header className="topbar">
        <a href="#/" className="brand">Ajaia Docs</a>
        <span className="who">{user.name} <small>{user.email}</small></span>
        <button onClick={signOut}>Sign out</button>
      </header>
      {docId ? <DocumentPage key={docId} id={docId} /> : <DocumentList />}
    </>
  );
}
