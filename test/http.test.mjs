import assert from 'node:assert/strict';
import test from 'node:test';
import { createRedactor, executeRequest, parseRequests, prepareRequest, sameRequest, shareUrl } from '../lib/http.mjs';

const replacement = '[afgeschermd]';

test('a different body invalidates an otherwise identical selection', () => {
  const deposit = 'POST https://example.test/items\n\n{"name":"one"}';
  const withdraw = 'POST https://example.test/items\n\n{"name":"two"}';
  const before = parseRequests([deposit, withdraw].join('\n###\n'));
  const after = parseRequests([withdraw, deposit].join('\n###\n'));
  assert.equal(sameRequest(before[1], after[1]), false);
  assert.equal(sameRequest(before[1], after[0]), true);
  assert.equal(before[1].line, 5);
});

test('parses request variables and rejects unknown values and invalid headers', () => {
  const [block] = parseRequests([
    '# Request', 'POST {{base}}/path', 'Authorization: Bearer {{secret.token}}', '', '{"id":{{id}}}',
  ].join('\r\n'));
  const variables = new Map([['base', 'https://example.test'], ['id', '42']]);
  assert.throws(() => prepareRequest(block, variables, new Map()), { key: 'missingSecret', line: 3 });
  const result = prepareRequest(block, variables, new Map([['token', 'token-value']]));
  assert.equal(result.body, '{"id":42}');
  assert.deepEqual(result.headers, [['Authorization', 'Bearer token-value'], ['Content-Type', 'application/json']]);
  assert.throws(() => prepareRequest(block, variables, new Map([['token', 'a\r\nb']])), { key: 'invalidHeader', line: 3 });
  const [unsafe] = parseRequests('GET https://example.test/{{secret.token}}');
  assert.throws(() => prepareRequest(unsafe, variables, new Map([['token', 'secret']])), { key: 'secretOnlyInHeader', line: 1 });
});

test('keeps redirects visible and redacts reflected secrets before display', async () => {
  const token = 'secret-token';
  const [block] = parseRequests('GET https://example.test/path?search=private#hidden\nX-API-Key: {{secret.token}}');
  const request = prepareRequest(block, new Map(), new Map([['token', token]]));
  const result = await executeRequest(request, {
    signal: new AbortController().signal, replacement,
    fetchImpl: async (url, options) => {
      assert.equal(options.redirect, 'manual');
      assert.deepEqual(options.headers, [['X-API-Key', token]]);
      return new Response('{"sec\\u0072et-token":"sec\\u0072et-token"}', {
        status: 302,
        headers: { Location: 'https://elsewhere.test/' + token, 'Set-Cookie': 'example=nonpublic' },
      });
    },
  });
  assert.equal(result.status, 302);
  assert.equal(JSON.parse(result.body)[replacement], replacement);
  assert.equal(new Map(result.headers).get('location'), 'https://elsewhere.test/' + replacement);
  assert.equal(new Map(result.shareHeaders).get('set-cookie'), replacement);
  const redact = createRedactor([token], replacement);
  assert.equal(shareUrl(request.url, redact, replacement), 'https://example.test/path?search=' + replacement);
});

test('a truncated response does not reveal the retained start of a secret', async () => {
  const limit = 1024 * 1024;
  const [block] = parseRequests('GET https://example.test\nX-API-Key: {{secret.token}}');
  const request = prepareRequest(block, new Map(), new Map([['token', 'abcabc']]));
  const input = 'x'.repeat(limit - 3) + 'abcabc';
  const result = await executeRequest(request, {
    signal: new AbortController().signal, replacement, fetchImpl: async () => new Response(input),
  });
  assert.equal(result.truncated, true);
  assert.equal(result.body, 'x'.repeat(limit - 3) + replacement);
  assert.equal(createRedactor(['aaa'], replacement)('aaa', true), replacement);
});

test('distinguishes manual cancellation, timeout, and certificate errors', async () => {
  const [block] = parseRequests('GET https://example.test');
  const request = prepareRequest(block, new Map(), new Map());
  const fail = async () => { throw new Error('untrusted message', { cause: { code: 'CERT_HAS_EXPIRED' } }); };
  const error = (signal, key) => assert.rejects(executeRequest(request, { signal, replacement, fetchImpl: fail }), { key });
  await error(new AbortController().signal, 'certificateError');
  await error(AbortSignal.abort(), 'cancelled');
  await error(AbortSignal.abort(new DOMException('Timed out', 'TimeoutError')), 'timedOut');
});
