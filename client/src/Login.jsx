import { useState } from 'react';
import { api } from './api.js';

const DEMO_ACCOUNTS = ['alice@example.com', 'bob@example.com', 'carol@example.com'];

export default function Login({ onLogin }) {
  const [email, setEmail] = useState(DEMO_ACCOUNTS[0]);
  const [password, setPassword] = useState('demo1234');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      onLogin(await api('/login', { method: 'POST', body: { email, password } }));
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  return (
    <main className="login">
      <h1>Ajaia Docs</h1>
      <p>Write and share documents with your team.</p>
      <form onSubmit={submit}>
        <label>Email<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        <label>Password<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      </form>
      <div className="demo">
        <p>Demo accounts (password <code>demo1234</code>):</p>
        {DEMO_ACCOUNTS.map((account) => (
          <button key={account} type="button" onClick={() => { setEmail(account); setPassword('demo1234'); }}>
            {account}
          </button>
        ))}
      </div>
    </main>
  );
}
