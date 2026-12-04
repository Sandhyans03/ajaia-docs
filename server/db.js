import { createClient } from '@libsql/client';
import { mkdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { hashPassword } from './auth.js';

export const DEMO_PASSWORD = 'demo1234';
const SEED_USERS = [
  ['u_alice', 'alice@example.com', 'Alice Rao'],
  ['u_bob', 'bob@example.com', 'Bob Mehta'],
  ['u_carol', 'carol@example.com', 'Carol Iyer'],
];

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
     id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, password_hash TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS documents (
     id TEXT PRIMARY KEY, owner_id TEXT NOT NULL REFERENCES users(id),
     title TEXT NOT NULL, content TEXT NOT NULL DEFAULT '',
     version INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS shares (
     document_id TEXT NOT NULL REFERENCES documents(id), user_id TEXT NOT NULL REFERENCES users(id),
     role TEXT NOT NULL CHECK (role IN ('viewer','editor')),
     PRIMARY KEY (document_id, user_id))`,
];

/** Uses Turso when TURSO_DATABASE_URL is set, otherwise a local SQLite file. */
export async function openDatabase(url = process.env.TURSO_DATABASE_URL) {
  if (!url) {
    mkdirSync('data', { recursive: true });
    url = 'file:data/app.db';
  }
  const db = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });
  await db.batch(SCHEMA, 'write');
  await seed(db);
  return db;
}

async function seed(db) {
  const { rows } = await db.execute('SELECT COUNT(*) AS n FROM users');
  if (Number(rows[0].n) > 0) return;

  const statements = SEED_USERS.map(([id, email, name]) => ({
    sql: 'INSERT INTO users (id, email, name, password_hash) VALUES (?, ?, ?, ?)',
    args: [id, email, name, hashPassword(DEMO_PASSWORD)],
  }));
  const docId = randomUUID();
  statements.push(
    {
      sql: 'INSERT INTO documents (id, owner_id, title, content, updated_at) VALUES (?, ?, ?, ?, ?)',
      args: [
        docId,
        'u_alice',
        'Welcome to Ajaia Docs',
        '<h1>Welcome</h1><p>This document is owned by <strong>Alice</strong> and shared with <em>Bob</em> as an editor.</p><ul><li><p>Use the toolbar to <u>format text</u></p></li><li><p>Changes save automatically</p></li></ul>',
        new Date().toISOString(),
      ],
    },
    { sql: "INSERT INTO shares (document_id, user_id, role) VALUES (?, 'u_bob', 'editor')", args: [docId] },
  );
  await db.batch(statements, 'write');
}
