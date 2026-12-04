import express from 'express';
import cookieParser from 'cookie-parser';
import multer from 'multer';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { cookieOptions, createToken, readToken, verifyPassword } from './auth.js';
import { fileToHtml, ImportError, MAX_CONTENT_CHARS, sanitize, SUPPORTED_EXTENSIONS } from './content.js';

const MAX_TITLE = 120;
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function cleanTitle(value) {
  if (typeof value !== 'string' || !value.trim()) throw new HttpError(400, 'Title cannot be empty.');
  if (value.trim().length > MAX_TITLE) throw new HttpError(400, `Title must be ${MAX_TITLE} characters or fewer.`);
  return value.trim();
}

function cleanContent(value) {
  if (typeof value !== 'string') throw new HttpError(400, 'Content must be a string.');
  if (value.length > MAX_CONTENT_CHARS) throw new HttpError(413, 'Document is too large.');
  return sanitize(value);
}

export function createApp(db, { secret }) {
  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());

  const query = async (sql, args = []) => (await db.execute({ sql, args })).rows;

  async function createDocument(ownerId, title, content) {
    const id = randomUUID();
    await query('INSERT INTO documents (id, owner_id, title, content, updated_at) VALUES (?, ?, ?, ?, ?)', [
      id, ownerId, title, content, new Date().toISOString(),
    ]);
    return id;
  }

  /**
   * Single place where document permissions are decided.
   * Users without access get 404 so document ids are not confirmed to exist.
   */
  async function loadDocument(id, userId, need = 'viewer') {
    const [doc] = await query(
      `SELECT d.*, u.name AS owner_name, s.role AS share_role
         FROM documents d
         JOIN users u ON u.id = d.owner_id
         LEFT JOIN shares s ON s.document_id = d.id AND s.user_id = ?
        WHERE d.id = ?`,
      [userId, id],
    );
    const role = doc && (doc.owner_id === userId ? 'owner' : doc.share_role);
    if (!role) throw new HttpError(404, 'Document not found, or you no longer have access.');
    const rank = { viewer: 1, editor: 2, owner: 3 };
    if (rank[role] < rank[need]) {
      throw new HttpError(403, need === 'owner' ? 'Only the owner can do that.' : 'You have view-only access.');
    }
    return {
      id: doc.id, title: doc.title, content: doc.content, version: Number(doc.version),
      updatedAt: doc.updated_at, ownerName: doc.owner_name, role,
    };
  }

  app.get('/api/health', (req, res) => res.json({ ok: true }));

  app.post('/api/login', async (req, res) => {
    const { email, password } = req.body ?? {};
    if (typeof email !== 'string' || typeof password !== 'string') {
      throw new HttpError(400, 'Email and password are required.');
    }
    const [user] = await query('SELECT * FROM users WHERE email = ?', [email.trim().toLowerCase()]);
    if (!user || !verifyPassword(password, user.password_hash)) throw new HttpError(401, 'Wrong email or password.');
    res.cookie('session', createToken(user.id, secret), cookieOptions);
    res.json({ id: user.id, email: user.email, name: user.name });
  });

  app.post('/api/logout', (req, res) => {
    res.clearCookie('session', { ...cookieOptions, maxAge: undefined });
    res.status(204).end();
  });

  // Everything below requires a session.
  app.use('/api', async (req, res, next) => {
    const userId = readToken(req.cookies.session, secret);
    const [user] = userId ? await query('SELECT id, email, name FROM users WHERE id = ?', [userId]) : [];
    if (!user) throw new HttpError(401, 'Please sign in.');
    req.user = { id: user.id, email: user.email, name: user.name };
    next();
  });

  app.get('/api/me', (req, res) => res.json(req.user));

  app.get('/api/docs', async (req, res) => {
    const rows = await query(
      `SELECT d.id, d.title, d.updated_at AS updatedAt, u.name AS ownerName,
              CASE WHEN d.owner_id = ? THEN 'owner' ELSE s.role END AS role,
              (SELECT COUNT(*) FROM shares x WHERE x.document_id = d.id) AS shareCount
         FROM documents d
         JOIN users u ON u.id = d.owner_id
         LEFT JOIN shares s ON s.document_id = d.id AND s.user_id = ?
        WHERE d.owner_id = ? OR s.user_id IS NOT NULL
        ORDER BY d.updated_at DESC`,
      [req.user.id, req.user.id, req.user.id],
    );
    const docs = rows.map((row) => ({
      id: row.id, title: row.title, updatedAt: row.updatedAt, ownerName: row.ownerName,
      role: row.role, shareCount: Number(row.shareCount),
    }));
    res.json({ owned: docs.filter((d) => d.role === 'owner'), shared: docs.filter((d) => d.role !== 'owner') });
  });

  app.post('/api/docs', async (req, res) => {
    const { title = 'Untitled document', content = '' } = req.body ?? {};
    const id = await createDocument(req.user.id, cleanTitle(title), cleanContent(content));
    res.status(201).json(await loadDocument(id, req.user.id));
  });

  app.get('/api/docs/:id', async (req, res) => {
    res.json(await loadDocument(req.params.id, req.user.id));
  });

  // Optimistic concurrency: a save only applies if the client edited the latest version.
  app.patch('/api/docs/:id', async (req, res) => {
    const doc = await loadDocument(req.params.id, req.user.id, 'editor');
    const { title, content, version } = req.body ?? {};
    if (!Number.isInteger(version)) throw new HttpError(400, 'A version number is required.');
    if (title === undefined && content === undefined) throw new HttpError(400, 'Nothing to update.');
    const updatedAt = new Date().toISOString();
    const result = await db.execute({
      sql: `UPDATE documents SET title = ?, content = ?, version = version + 1, updated_at = ?
             WHERE id = ? AND version = ?`,
      args: [
        title === undefined ? doc.title : cleanTitle(title),
        content === undefined ? doc.content : cleanContent(content),
        updatedAt, doc.id, version,
      ],
    });
    if (result.rowsAffected === 0) throw new HttpError(409, 'Someone else saved a newer version of this document.');
    res.json({ version: version + 1, updatedAt });
  });

  app.delete('/api/docs/:id', async (req, res) => {
    const doc = await loadDocument(req.params.id, req.user.id, 'owner');
    await db.batch(
      [
        { sql: 'DELETE FROM shares WHERE document_id = ?', args: [doc.id] },
        { sql: 'DELETE FROM documents WHERE id = ?', args: [doc.id] },
      ],
      'write',
    );
    res.status(204).end();
  });

  const listShares = (docId) =>
    query(
      `SELECT u.id AS userId, u.name, u.email, s.role FROM shares s
         JOIN users u ON u.id = s.user_id WHERE s.document_id = ? ORDER BY u.name`,
      [docId],
    );

  app.get('/api/docs/:id/shares', async (req, res) => {
    const doc = await loadDocument(req.params.id, req.user.id, 'owner');
    res.json(await listShares(doc.id));
  });

  app.put('/api/docs/:id/shares', async (req, res) => {
    const doc = await loadDocument(req.params.id, req.user.id, 'owner');
    const { email, role } = req.body ?? {};
    if (typeof email !== 'string' || !email.trim()) throw new HttpError(400, 'Enter an email address.');
    if (!['viewer', 'editor'].includes(role)) throw new HttpError(400, 'Role must be viewer or editor.');
    const [target] = await query('SELECT id FROM users WHERE email = ?', [email.trim().toLowerCase()]);
    if (!target) throw new HttpError(404, 'No user has that email address.');
    if (target.id === req.user.id) throw new HttpError(400, 'You already own this document.');
    await query(
      `INSERT INTO shares (document_id, user_id, role) VALUES (?, ?, ?)
       ON CONFLICT (document_id, user_id) DO UPDATE SET role = excluded.role`,
      [doc.id, target.id, role],
    );
    res.json(await listShares(doc.id));
  });

  app.delete('/api/docs/:id/shares/:userId', async (req, res) => {
    const doc = await loadDocument(req.params.id, req.user.id, 'owner');
    await query('DELETE FROM shares WHERE document_id = ? AND user_id = ?', [doc.id, req.params.userId]);
    res.json(await listShares(doc.id));
  });

  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
    defParamCharset: 'utf8',
  });

  app.post('/api/import', upload.single('file'), async (req, res) => {
    if (!req.file) throw new HttpError(400, 'Choose a file to import.');
    const extension = path.extname(req.file.originalname).toLowerCase();
    if (!SUPPORTED_EXTENSIONS.includes(extension)) {
      throw new HttpError(415, `Unsupported file type. Use ${SUPPORTED_EXTENSIONS.join(', ')}.`);
    }
    const content = await fileToHtml(extension, req.file.buffer);
    const name = path.basename(req.file.originalname, path.extname(req.file.originalname)).trim();
    const id = await createDocument(req.user.id, name.slice(0, MAX_TITLE) || 'Imported document', content);
    res.status(201).json(await loadDocument(id, req.user.id));
  });

  app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));
  app.use(express.static('dist'));

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof multer.MulterError) {
      const tooBig = error.code === 'LIMIT_FILE_SIZE';
      return res.status(tooBig ? 413 : 400).json({ error: tooBig ? 'Files must be 2 MB or smaller.' : 'Upload failed.' });
    }
    if (error instanceof ImportError) return res.status(422).json({ error: error.message });
    const status = error.status ?? 500;
    if (status >= 500) console.error(error);
    res.status(status).json({ error: status >= 500 ? 'Something went wrong on the server.' : error.message });
  });

  return app;
}
