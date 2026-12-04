import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createApp } from '../server/app.js';
import { openDatabase } from '../server/db.js';

let dir, db, app, alice, bob, carol;

async function signIn(email) {
  const agent = request.agent(app);
  await agent.post('/api/login').send({ email, password: 'demo1234' }).expect(200);
  return agent;
}

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'docs-test-'));
  db = await openDatabase(`file:${path.join(dir, 'test.db')}`);
  app = createApp(db, { secret: 'test-secret' });
  [alice, bob, carol] = await Promise.all(['alice', 'bob', 'carol'].map((n) => signIn(`${n}@example.com`)));
});

afterAll(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('sharing and access control', () => {
  it('enforces owner, editor, viewer and no-access rules end to end', async () => {
    const { body: doc } = await alice.post('/api/docs').send({ title: 'Plan' }).expect(201);
    const url = `/api/docs/${doc.id}`;

    await bob.get(url).expect(404);

    await alice.put(`${url}/shares`).send({ email: 'bob@example.com', role: 'viewer' }).expect(200);
    await bob.get(url).expect(200);
    await bob.patch(url).send({ content: '<p>x</p>', version: 1 }).expect(403);
    const { body: list } = await bob.get('/api/docs').expect(200);
    expect(list.shared.map((d) => d.id)).toContain(doc.id);
    expect(list.owned.map((d) => d.id)).not.toContain(doc.id);

    await alice.put(`${url}/shares`).send({ email: 'bob@example.com', role: 'editor' }).expect(200);
    await bob.patch(url).send({ content: '<p>from bob</p>', version: 1 }).expect(200);
    await bob.put(`${url}/shares`).send({ email: 'carol@example.com', role: 'editor' }).expect(403);
    await bob.delete(url).expect(403);
    await carol.get(url).expect(404);

    const { body: bobUser } = await bob.get('/api/me');
    await alice.delete(`${url}/shares/${bobUser.id}`).expect(200);
    await bob.get(url).expect(404);
  });

  it('rejects unauthenticated requests and forged sessions', async () => {
    await request(app).get('/api/docs').expect(401);
    await request(app).get('/api/docs').set('Cookie', 'session=u_alice.9999999999999.forged').expect(401);
  });
});

describe('persistence', () => {
  it('keeps formatting, strips unsafe markup and refuses stale saves', async () => {
    const { body: doc } = await alice.post('/api/docs').send({}).expect(201);
    const url = `/api/docs/${doc.id}`;
    const formatted = '<h2>Title</h2><p><strong>b</strong> <em>i</em> <u>u</u></p><ol><li><p>one</p></li></ol>';

    await alice.patch(url).send({ content: `${formatted}<script>alert(1)</script>`, version: 1 }).expect(200);
    await alice.patch(url).send({ content: '<p>stale</p>', version: 1 }).expect(409);

    const { body: saved } = await alice.get(url).expect(200);
    expect(saved.content).toBe(formatted);
    expect(saved.version).toBe(2);
  });

  it('validates titles', async () => {
    await alice.post('/api/docs').send({ title: '   ' }).expect(400);
    await alice.post('/api/docs').send({ title: 'x'.repeat(121) }).expect(400);
  });
});

describe('file import', () => {
  const importFile = (name, data) => alice.post('/api/import').attach('file', Buffer.from(data), name);

  it('turns Markdown into an editable document', async () => {
    const { body } = await importFile('Notes.md', '# Hello\n\n- one\n- **two**\n').expect(201);
    expect(body.title).toBe('Notes');
    expect(body.content).toContain('<h1>Hello</h1>');
    expect(body.content).toContain('<strong>two</strong>');
  });

  it('treats .txt content as text, not markup', async () => {
    const { body } = await importFile('a.txt', '<img src=x onerror=alert(1)>').expect(201);
    expect(body.content).toBe('<p>&lt;img src=x onerror=alert(1)&gt;</p>');
  });

  it('rejects unsupported, empty, damaged and oversized files', async () => {
    await importFile('a.pdf', 'data').expect(415);
    await importFile('empty.txt', '   ').expect(422);
    await importFile('broken.docx', 'not a zip').expect(422);
    await importFile('big.txt', 'a'.repeat(2 * 1024 * 1024 + 1)).expect(413);
  });
});
