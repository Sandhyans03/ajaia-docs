import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.js';

const DELAY_MS = 800;
const RETRY_MS = 5000;

let lastSave = Promise.resolve();
/** Resolves once the latest save has finished, so later reads are not stale. */
export const savesSettled = () => lastSave;

/**
 * Debounced autosave. Only one request is in flight at a time, so version numbers
 * stay in order; edits made during a save are sent in the next one.
 */
export function useAutosave(id) {
  const [status, setStatus] = useState('saved'); // saved | pending | saving | error | conflict | blocked
  const [message, setMessage] = useState('');
  const version = useRef(0);
  const pending = useRef({});
  const timer = useRef(null);
  const inFlight = useRef(false);
  const current = useRef(Promise.resolve());
  const stopped = useRef(false);
  const retry = useRef(() => {});

  const send = useCallback(async ({ keepalive = false } = {}) => {
    clearTimeout(timer.current);
    const changes = pending.current;
    pending.current = {};
    inFlight.current = true;
    setStatus('saving');
    try {
      const result = await api(`/docs/${id}`, {
        method: 'PATCH',
        body: { ...changes, version: version.current },
        keepalive,
      });
      version.current = result.version;
      inFlight.current = false;
      if (Object.keys(pending.current).length) return send();
      setStatus('saved');
      setMessage('');
    } catch (e) {
      inFlight.current = false;
      pending.current = { ...changes, ...pending.current }; // never drop unsaved edits
      setMessage(e.message);
      if (e.status === 409) {
        stopped.current = true;
        setStatus('conflict');
      } else if ([401, 403, 404, 413].includes(e.status)) {
        stopped.current = e.status !== 413;
        setStatus('blocked');
      } else {
        setStatus('error');
        if (e.status !== 400) timer.current = setTimeout(() => retry.current(), RETRY_MS);
      }
    }
  }, [id]);

  const flush = useCallback((options) => {
    clearTimeout(timer.current);
    if (inFlight.current) return current.current;
    if (stopped.current || Object.keys(pending.current).length === 0) return Promise.resolve();
    current.current = send(options);
    lastSave = current.current;
    return current.current;
  }, [send]);

  retry.current = flush;

  const queue = useCallback((changes) => {
    pending.current = { ...pending.current, ...changes };
    if (stopped.current) return;
    setStatus('pending');
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, DELAY_MS);
  }, [flush]);

  // Save on navigating away; warn if the tab is closed with unsaved work.
  useEffect(() => {
    const warn = (event) => {
      if (inFlight.current || Object.keys(pending.current).length) {
        flush({ keepalive: true });
        event.preventDefault();
      }
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
      flush();
    };
  }, [flush]);

  return { status, message, version, queue, flush };
}
