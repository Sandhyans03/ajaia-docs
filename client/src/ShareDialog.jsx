import { useEffect, useRef, useState } from 'react';
import { api } from './api.js';

export default function ShareDialog({ docId, onClose }) {
  const dialog = useRef(null);
  const [shares, setShares] = useState([]);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('editor');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!dialog.current.open) dialog.current.showModal();
    api(`/docs/${docId}/shares`).then(setShares, (e) => setError(e.message));
  }, [docId]);

  async function update(request) {
    setError('');
    try {
      setShares(await request());
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    }
  }

  const grant = (targetEmail, targetRole) =>
    update(() => api(`/docs/${docId}/shares`, { method: 'PUT', body: { email: targetEmail, role: targetRole } }));

  async function submit(event) {
    event.preventDefault();
    if (await grant(email, role)) setEmail('');
  }

  return (
    <dialog ref={dialog} onClose={onClose}>
      <h2>Share document</h2>
      <form onSubmit={submit} className="share-form">
        <input type="email" placeholder="bob@example.com" aria-label="Email to share with" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <select aria-label="Permission" value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="editor">Can edit</option>
          <option value="viewer">Can view</option>
        </select>
        <button className="primary">Share</button>
      </form>
      {error && <p className="error" role="alert">{error}</p>}
      <h3>People with access</h3>
      {shares.length === 0 && <p className="empty">Only you.</p>}
      <ul className="share-list">
        {shares.map((share) => (
          <li key={share.userId}>
            <span>{share.name}<small>{share.email}</small></span>
            <select aria-label={`Permission for ${share.name}`} value={share.role} onChange={(e) => grant(share.email, e.target.value)}>
              <option value="editor">Can edit</option>
              <option value="viewer">Can view</option>
            </select>
            <button onClick={() => update(() => api(`/docs/${docId}/shares/${share.userId}`, { method: 'DELETE' }))}>Remove</button>
          </li>
        ))}
      </ul>
      <button onClick={() => dialog.current.close()}>Done</button>
    </dialog>
  );
}
