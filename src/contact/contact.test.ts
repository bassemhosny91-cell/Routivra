import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handleContact } from './server.ts';
import { validate, type ContactMessage } from './validate.ts';

const good = {
  name: 'Test Person',
  company: '',
  email: 'test@example.com',
  topic: 'project-quote',
  message: 'Hello',
};
const post = (body: unknown, headers: Record<string, string> = {}, method = 'POST') =>
  new Request('https://site.example/api/contact', {
    method,
    headers: { origin: 'https://site.example', 'content-type': 'application/json', ...headers },
    body: method === 'GET' ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
async function run(request: Request, fail = false) {
  const delivered: ContactMessage[] = [];
  const response = await handleContact(request, async (message) => {
    if (fail) throw new Error('mail server down');
    delivered.push(message);
  });
  return { status: response.status, body: await response.json(), delivered };
}

test('accepts a complete message, company optional', () => {
  assert.deepEqual(validate(good), { ok: true, message: good });
});
test('requires name, email and message', () => {
  assert.deepEqual(validate({ topic: 'project-quote', name: ' ' }), {
    ok: false,
    problems: { name: 'required', email: 'required', message: 'required' },
  });
});
test('rejects bad email addresses', () => {
  for (const email of ['a', 'a@b', 'a b@c.com', 'a@c.com\nBcc: x@y.com', 'a@b@c.com', '<a@b.com>'])
    assert.equal(validate({ ...good, email }).ok, false, email);
});
test('rejects unknown topics', () => {
  for (const topic of ['nope', '', undefined, '__proto__', ['project-quote']])
    assert.deepEqual(validate({ ...good, topic }), { ok: false, problems: { topic: 'invalid' } });
});
test('rejects text that is too long', () => {
  assert.equal(validate({ ...good, message: 'x'.repeat(5001) }).ok, false);
  assert.equal(validate({ ...good, message: 'x'.repeat(5000) }).ok, true);
});
test('keeps names on one line', () => {
  const result = validate({ ...good, name: 'A\r\nBcc: x@y.com' });
  assert.ok(result.ok);
  assert.equal(result.message.name, 'A Bcc: x@y.com');
});

test('server delivers a good message once and only then says sent', async () => {
  const { status, body, delivered } = await run(post({ ...good, fillMs: 9000, website: '' }));
  assert.equal(status, 200);
  assert.deepEqual(body, { sent: true });
  assert.deepEqual(delivered, [good]);
});
test('server never says sent when delivery fails', async () => {
  const { status, body } = await run(post({ ...good, fillMs: 9000 }), true);
  assert.equal(status, 502);
  assert.deepEqual(body, { sent: false });
});
test('server refuses spam, other sites, bad data and other methods', async () => {
  const ok = { ...good, fillMs: 9000 };
  const cases: [Request, number][] = [
    [post({ ...ok, website: 'http://spam' }), 400],
    [post({ ...ok, fillMs: 200 }), 400],
    [post(good), 400],
    [post(ok, { origin: 'https://other.example' }), 403],
    [post(ok, { 'content-type': 'text/plain' }), 415],
    [post('{broken'), 400],
    [post('null'), 400],
    [post({ ...ok, pad: 'x'.repeat(50_000) }), 413],
    [post({ ...ok, email: 'nope' }), 422],
    [post({ ...ok, topic: 'nope' }), 422],
    [post(null, {}, 'GET'), 405],
  ];
  for (const [request, expected] of cases) {
    const { status, body, delivered } = await run(request);
    assert.equal(status, expected);
    assert.equal(body.sent, false);
    assert.equal(delivered.length, 0);
  }
});
