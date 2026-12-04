import { randomBytes } from 'node:crypto';
import { createApp } from './app.js';
import { openDatabase } from './db.js';

const production = process.env.NODE_ENV === 'production';
if (production && !process.env.SESSION_SECRET) throw new Error('SESSION_SECRET must be set in production.');
// Without a database URL a hosted instance would silently lose data on every restart.
if (production && !process.env.TURSO_DATABASE_URL) throw new Error('TURSO_DATABASE_URL must be set in production.');

const secret = process.env.SESSION_SECRET ?? randomBytes(32).toString('hex');
const port = Number(process.env.PORT) || 3001;

const db = await openDatabase();
createApp(db, { secret }).listen(port, () => console.log(`Listening on http://localhost:${port}`));
