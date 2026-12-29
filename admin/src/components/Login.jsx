import { useState } from 'react';
import * as api from '../lib/api.js';

export default function Login({ onSuccess }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const session = await api.login(username, password);
      onSuccess(session.username);
    } catch (err) {
      setError(err.message || 'Login failed. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center px-4">
      <div className="blob-field" aria-hidden="true">
        <div className="blob blob-1" />
        <div className="blob blob-2" />
        <div className="blob blob-3" />
      </div>

      <form onSubmit={handleSubmit} className="glass-panel w-full max-w-sm p-8">
        <h1 className="text-2xl font-extrabold text-ink">Event Sync</h1>
        <p className="mt-1 text-sm text-muted">Sign in to manage employee birthdays.</p>

        <div className="mt-6 flex flex-col gap-4">
          <label className="flex flex-col gap-1.5 text-sm font-medium text-ink">
            Username
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              autoFocus
              required
              autoComplete="username"
              className="rounded-xl border border-border bg-[rgba(255,255,255,0.05)] px-3 py-2.5 text-sm text-ink outline-none focus:border-[var(--color-blue)]"
            />
          </label>
          <label className="flex flex-col gap-1.5 text-sm font-medium text-ink">
            Password
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="current-password"
              className="rounded-xl border border-border bg-[rgba(255,255,255,0.05)] px-3 py-2.5 text-sm text-ink outline-none focus:border-[var(--color-blue)]"
            />
          </label>
        </div>

        {error ? <p className="mt-4 text-sm text-[var(--color-danger)]">{error}</p> : null}

        <button
          type="submit"
          disabled={loading}
          className="rainbow-btn mt-6 w-full rounded-xl px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60"
        >
          {loading ? 'Signing in...' : 'Sign in'}
        </button>
      </form>
    </div>
  );
}
