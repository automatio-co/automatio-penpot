import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { AutomatioError, call, pictureOf, readTexts, resultOf, startTask, textOnly, textsGoal, toWebAddress } from '../plugin/automatio.js';

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

/** Answers the calls one after the other. An Error is a lost connection. */
function answerWith(/** @type {(Error | [number, unknown])[]} */ ...answers) {
  /** @type {{ url: string, body: any }[]} */
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url: String(url), body: options?.body && JSON.parse(String(options.body)) });
    const next = answers.shift();
    assert(next, 'one call too many');
    if (next instanceof Error) throw next;
    return new Response(typeof next[1] === 'string' ? next[1] : JSON.stringify(next[1]), { status: next[0] });
  };
  return calls;
}

test('a refusal carries what the user can do', async () => {
  answerWith([402, { error: 'No credits left', remedy: { action: 'Add credits.' } }]);
  await assert.rejects(call('key', '/x'), (error) => error instanceof AutomatioError && error.message === 'No credits left. Add credits.' && !error.isPassing);
});

test('an answer that is no JSON is not taken for a result', async () => {
  answerWith([200, '<html>']);
  await assert.rejects(call('key', '/x'), /could not be read/);
});

test('a lost start is sent again with the same request id', async () => {
  const calls = answerWith(new Error('offline'), [200, { jobId: 'a', status: 'running' }]);
  assert.equal((await startTask('key', 'goal', 'id-1')).jobId, 'a');
  assert.deepEqual(calls.map(({ body }) => body.idempotencyKey), ['id-1', 'id-1']);
});

test('too much text is refused before a call', async () => {
  answerWith();
  await assert.rejects(startTask('key', 'x'.repeat(24_001), 'id'), /Select fewer layers/);
});

test('the task is followed over a busy server until it is done', async () => {
  answerWith([200, { status: 'running' }], [503, {}], [200, { status: 'completed', result: ' done ' }]);
  assert.equal(await resultOf('key', 'a', 1), 'done');
});

test('a remark before the answer stays out of the text box', () => {
  assert.equal(textOnly('I have the facts. Here is the text:\n\n=== TEXT ===\n\ndone\n'), 'done');
  assert.equal(textOnly('A\n===\nB'), 'A\n===\nB');
  assert.equal(textOnly('all\n\n=== TEXT ==='), 'all');
});

test('a task that ends without a result says so', async () => {
  for (const [job, message] of /** @type {const} */ ([
    [{ status: 'failed' }, /ended without a result/],
    [{ status: 'completed', result: '' }, /ended without a result/],
    [{ status: 'cancelled' }, /was stopped/],
    [{ status: 'awaiting_input', result: 'Which one?' }, /needs an answer/],
    [{ status: 'completed', result: 'x', resultWithheld: 'mail' }, /does not hand/],
  ])) {
    answerWith([200, job]);
    await assert.rejects(resultOf('key', 'a', 1), message);
  }
});

test('new texts are read back one for each layer', () => {
  const texts = ['Save "all"', 'Line one\nline two', '[1] ü'];
  assert(textsGoal('Translate', texts).includes(JSON.stringify(texts, null, 1)));
  assert.deepEqual(readTexts(JSON.stringify(texts), 3), texts);
  assert.deepEqual(readTexts('```json\n["a", "b"]\n```', 2), ['a', 'b']);
  for (const [answer, count] of /** @type {const} */ ([['["a"]', 2], ['["a", 2]', 2], ['Sorry, no.', 1], ['', 1]])) {
    assert.throws(() => readTexts(answer, count), /one text for each layer/);
  }
});

test('web addresses are completed, other words are not', () => {
  assert.equal(toWebAddress(' example.com/a '), 'https://example.com/a');
  assert.equal(toWebAddress('http://example.com'), 'http://example.com/');
  for (const typed of ['', 'two words.com', 'localhost', 'ftp://example.com', 'javascript:alert(1)']) assert.equal(toWebAddress(typed), undefined, typed);
});

test('a picture of a page', async () => {
  const calls = answerWith([200, { data: { screenshotUrl: 'https://pictures.example/1.png', title: '' } }], [200, { error: 'Blocked' }]);
  assert.deepEqual(await pictureOf('key', 'https://example.com/', true), { title: 'https://example.com/', url: 'https://pictures.example/1.png' });
  assert.deepEqual(calls[0].body, { url: 'https://example.com/', fullPage: true });
  await assert.rejects(pictureOf('key', 'https://example.com/', false), /Blocked/);
});
