import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { registerHooks } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

test('window handlers isolate secrets, cancel stale responses and send the reviewed message', async () => {
  const scope = new AsyncLocalStorage();
  const projectData = new Map();
  const keychain = new Map();
  const commands = new Map();
  const messages = [];
  let handlers;
  let continueResponse;
  const disposable = () => ({ dispose() {} });
  const projectKey = key => JSON.stringify([scope.getStore().project.root, key]);
  const sdk = {
    chats: {
      list: async () => [{ id: 'chat-' + scope.getStore().window, title: 'Local test chat' }],
      send: async (id, message) => messages.push({ id, message }),
    },
    commands: { register: (id, fn) => { commands.set(id, fn); return disposable(); } },
    dialogs: {},
    i18n: { t: key => key === 'redacted' ? '[redacted]' : key },
    notify: { error: message => { throw new Error(message); } },
    panels: {
      handle: (_, registered) => { handlers = registered; return disposable(); },
      open: async () => {},
      emit() {},
      onClose: disposable,
    },
    projects: { onOpen: disposable },
    secrets: {
      get: async key => keychain.get(key),
      set: async (key, value) => keychain.set(key, value),
      delete: async key => keychain.delete(key),
    },
    settings: { get: async () => 30 },
    storage: {
      project: {
        get: async key => structuredClone(projectData.get(projectKey(key))),
        set: async (key, value) => projectData.set(projectKey(key), structuredClone(value)),
      },
    },
  };
  const sharedSdk = Symbol.for('stellar.api-client.test.sdk');
  globalThis[sharedSdk] = sdk;
  const moduleUrl = 'data:text/javascript,' + encodeURIComponent(
    'export const {' + Object.keys(sdk).join(',') + '} = globalThis[Symbol.for("stellar.api-client.test.sdk")];',
  );
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      return specifier === 'stellar/extension' ? { url: moduleUrl, shortCircuit: true } : next(specifier, context);
    },
  });
  const originalFetch = globalThis.fetch;
  const roots = await Promise.all(['a', 'b'].map(id => mkdtemp(path.join(tmpdir(), 'api-client-' + id + '-'))));
  const contexts = roots.map((root, index) => ({ project: { root }, window: index + 1 }));
  const files = roots.map(root => path.join(root, 'test.http'));
  const invoke = (index, fn, args = {}) => scope.run(contexts[index], () => fn(args, contexts[index]));
  const call = (index, name, args) => invoke(index, handlers[name], args);
  const run = async index => {
    const { value: state } = await call(index, 'state');
    return call(index, 'run', { selectionId: state.selectionId, environmentId: state.active });
  };
  let extension;
  try {
    extension = await import('../main.mjs');
    extension.activate({ subscriptions: [] });
    await Promise.all(files.map(file => writeFile(file, [
      'GET https://example.test/items?query=private',
      'Authorization: Bearer {{secret.token}}',
      'Accept: application/json',
      '',
      '###',
      '# Second request',
      'POST https://example.test/items',
      '',
      '{"name":"example"}',
    ].join('\n'))));
    await Promise.all(files.map((file, index) => invoke(index, commands.get('api-client.open-file'), { paths: [file] })));
    const openFromEditor = line => invoke(0, commands.get('api-client.open-file'), { path: 'test.http', line });
    for (const line of [5, 6, 7, 9]) {
      await openFromEditor(line);
      assert.equal((await call(0, 'state')).value.selected, 1);
    }
    await openFromEditor(2);
    assert.equal((await call(0, 'state')).value.selected, 0);
    const writeToken = (index, value) => call(index, 'environment', {
      action: 'setValue', id: 'local', name: 'token', value, secret: true,
    });
    await Promise.all([writeToken(0, 'alpha-secret'), writeToken(1, 'beta-secret')]);
    assert.equal(JSON.stringify([...projectData.values()]).includes('-secret'), false);

    const sentHeaders = [];
    globalThis.fetch = async (_, options) => {
      const requestHeaders = new Headers(options.headers);
      assert.equal(requestHeaders.get('accept'), 'application/json');
      const header = requestHeaders.get('authorization');
      sentHeaders.push(header);
      return new Response(JSON.stringify({ echo: header }), {
        status: 400, headers: { 'X-Echo': header, 'Set-Cookie': 'session=private-cookie' },
      });
    };
    assert.equal((await call(0, 'run', { selectionId: 'stale', environmentId: 'local' })).error.key, 'requestChanged');
    await Promise.all([run(0), run(1)]);
    assert.deepEqual(sentHeaders.sort(), ['Bearer alpha-secret', 'Bearer beta-secret']);
    const { value: first } = await call(0, 'state');
    assert.equal(first.response.status, 400);
    assert.equal(JSON.parse(first.response.body).echo, 'Bearer [redacted]');
    assert.equal(new Map(first.response.headers).get('x-echo'), 'Bearer [redacted]');

    const options = { id: first.response.id, include: { requestHeaders: true } };
    const { value: preview } = await call(0, 'shareOptions', options);
    assert.deepEqual(preview.available.map(chat => chat.id), ['chat-1']);
    assert.match(preview.message, /query=\[redacted\]/);
    assert.match(preview.message, /Accept: application\/json/);
    assert.match(preview.message, /Authorization: \[redacted\]/);
    const headerOptions = { id: first.response.id, include: { responseHeaders: true } };
    const { value: headerPreview } = await call(0, 'shareOptions', headerOptions);
    assert.match(headerPreview.message, /set-cookie: \[redacted\]/);
    assert.match(headerPreview.message, /x-echo: Bearer \[redacted\]/);
    assert.doesNotMatch(headerPreview.message, /private-cookie|alpha-secret|Authorization:/);
    assert.equal((await call(0, 'send', { ...options, chat: 'chat-2', message: preview.message })).error.key, 'closedChat');
    assert.equal((await call(0, 'send', { ...options, chat: 'chat-1', message: 'alpha-secret' })).error.key, 'secretInMessage');
    await call(0, 'send', { ...options, chat: 'chat-1', message: preview.message });
    assert.deepEqual(messages, [{ id: 'chat-1', message: preview.message }]);

    let requestStarted;
    const started = new Promise(resolve => { requestStarted = resolve; });
    globalThis.fetch = async () => {
      requestStarted();
      return new Promise(resolve => { continueResponse = resolve; });
    };
    const pending = run(0);
    await started;
    await call(0, 'environment', { action: 'add', name: 'Other' });
    continueResponse(new Response('old response'));
    await pending;
    const { value: switched } = await call(0, 'state');
    assert.equal(switched.running, false);
    assert.equal(switched.response, null);
    assert.equal((await call(0, 'shareOptions', options)).error.key, 'responseChanged');
    assert.equal((await call(1, 'state')).value.response.status, 400);
  } finally {
    extension?.deactivate();
    globalThis.fetch = originalFetch;
    delete globalThis[sharedSdk];
    hooks.deregister();
    await Promise.all(roots.map(root => rm(root, { force: true, recursive: true })));
  }
});
