import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { open, realpath } from 'node:fs/promises';
import path from 'node:path';
import { chats, commands, dialogs, i18n, notify, panels, projects, secrets, settings, storage } from 'stellar/extension';
import {
  ClientError, VARIABLE_NAME, createRedactor, executeRequest, limitText, parseRequests, prepareRequest,
  safeHeaders, sameRequest, shareUrl,
} from './lib/http.mjs';

const panelId = 'client';
const storageKey = 'api-client';
const defaultEnvironment = 'local';
const sessions = new Map();
const writes = new Map();
const fileLimit = 1024 * 1024;

function newEnvironment(name, id = randomUUID()) {
  return { id, name, variables: [], secretNames: [] };
}

async function config() {
  return (await storage.project.get(storageKey)) ?? {
    file: null, active: defaultEnvironment, environments: [newEnvironment(null, defaultEnvironment)],
  };
}

function updateConfig(root, edit) {
  const operation = (writes.get(root) ?? Promise.resolve()).catch(() => {}).then(async () => {
    const current = await config();
    const undo = [];
    try {
      const next = await edit(structuredClone(current), undo);
      undo.push(() => storage.project.set(storageKey, current));
      await storage.project.set(storageKey, next);
    } catch (error) {
      await Promise.allSettled(undo.reverse().map(restore => restore()));
      throw error;
    }
  });
  writes.set(root, operation);
  return operation.finally(() => {
    if (writes.get(root) === operation) writes.delete(root);
  });
}

function invalidate(window) {
  // The SDK broadcasts panel events. Each panel refreshes through its own window handler.
  panels.emit(panelId, 'changed', { window });
}

function clearResult(state) {
  state.running?.abort();
  state.running = null;
  state.result = null;
  state.notice = null;
}

function inside(root, file) {
  const relative = path.relative(root, file);
  return relative && relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}

async function loadFile(root, file) {
  try {
    const absolute = path.resolve(root, file);
    if (!inside(root, absolute) || path.extname(absolute).toLowerCase() !== '.http') throw new ClientError('invalidFile');
    const resolved = await realpath(absolute);
    if (!inside(root, resolved)) throw new ClientError('invalidFile');
    const handle = await open(resolved, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
    try {
      const info = await handle.stat();
      if (!info.isFile()) throw new ClientError('invalidFile');
      if (info.size > fileLimit) throw new ClientError('fileTooLarge');
      const bytes = Buffer.alloc(info.size + 1);
      let length = 0;
      while (length < bytes.length) {
        const { bytesRead } = await handle.read(bytes, length, bytes.length - length, length);
        if (!bytesRead) break;
        length += bytesRead;
      }
      if (length > fileLimit) throw new ClientError('fileTooLarge');
      if (length !== info.size) throw new ClientError('cannotReadFile');
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, length));
      return { file: path.relative(root, absolute), requests: parseRequests(text) };
    } finally {
      await handle.close();
    }
  } catch (error) {
    throw error instanceof ClientError ? error : new ClientError('cannotReadFile');
  }
}

function installFile(state, { file, requests }, selected = requests.length ? 0 : null) {
  clearResult(state);
  Object.assign(state, { file, requests, selected, selectionId: randomUUID() });
}

function discardSession(window) {
  const old = sessions.get(window);
  if (!old) return;
  clearResult(old);
  sessions.delete(window);
}

async function session({ window, project }) {
  if (!project?.root) throw new ClientError('noProject');
  let state = sessions.get(window);
  if (state?.project !== project.root) {
    discardSession(window);
    state = { project: project.root, file: null, requests: [], selected: null, result: null, running: null, notice: null };
    state.ready = (async () => {
      state.root = await realpath(project.root);
      const saved = await config();
      if (saved.file) {
        try {
          installFile(state, await loadFile(state.root, saved.file));
        } catch (error) {
          state.notice = publicError(error);
        }
      }
    })();
    sessions.set(window, state);
  }
  await state.ready;
  return state;
}

function publicError(error) {
  return error instanceof ClientError
    ? { key: error.key, vars: error.vars, line: error.line }
    : { key: 'unexpectedError' };
}

function displayUrl(url, ordinary) {
  return url?.replace(/\{\{([A-Za-z][A-Za-z0-9_]*)\}\}/g, (original, name) => ordinary.get(name) ?? original)
    .replace(/^(https?:\/\/)[^/?#]*@/i, '$1[•••]@');
}

async function snapshot(state, window) {
  const saved = await config();
  const ordinary = new Map(saved.environments.find(item => item.id === saved.active).variables);
  const result = state.result;
  return {
    window, file: state.file, selected: state.selected, selectionId: state.selectionId, running: Boolean(state.running),
    notice: state.notice, active: saved.active, environments: saved.environments,
    requests: state.requests.map(block => ({ line: block.line, method: block.method, url: displayUrl(block.url, ordinary) })),
    response: result && {
      id: result.id, status: result.response.status, statusText: result.response.statusText,
      elapsed: result.response.elapsed, headers: result.response.headers, body: result.response.body,
      binary: result.response.binary, truncated: result.response.truncated, contentType: result.response.contentType,
    },
  };
}

async function chooseFile(state, window, file, line) {
  if (!file) return;
  const requested = path.isAbsolute(file) && inside(state.project, file) ? path.relative(state.project, file) : file;
  const loaded = await loadFile(state.root, requested);
  await updateConfig(state.project, saved => ({ ...saved, file: loaded.file }));
  if (sessions.get(window) !== state) return;
  const current = Number.isInteger(line) && line > 0
    ? loaded.requests.findLastIndex(request => request.startLine <= line)
    : -1;
  installFile(state, loaded, loaded.requests.length ? Math.max(0, current) : null);
  invalidate(window);
}

async function pickFile(state, window) {
  const paths = await dialogs.pickFile({
    title: i18n.t('openFile'), directory: state.root, multiple: false,
    filters: [{ name: 'HTTP', extensions: ['http'] }],
  });
  if (sessions.get(window) === state) await chooseFile(state, window, paths?.[0]);
}

function secretKey(root, id, name) {
  const project = createHash('sha256').update(root).digest('hex');
  return `http:${project}:${id}:${name}`;
}

async function updateSecret(key, value, undo) {
  const previous = await secrets.get(key);
  const write = next => next === undefined ? secrets.delete(key) : secrets.set(key, next);
  undo.push(() => write(previous));
  await write(value);
}

async function run(state, window, { selectionId, environmentId }) {
  if (state.running) return;
  if (!state.file || state.selected === null) throw new ClientError('pickRequest');
  if (state.selectionId !== selectionId) throw new ClientError('requestChanged');
  const controller = new AbortController();
  const index = state.selected;
  const previous = state.requests[index];
  state.running = controller;
  state.result = null;
  state.notice = null;
  invalidate(window);

  try {
    const loaded = await loadFile(state.root, state.file);
    if (controller.signal.aborted) return;
    if (previous?.error && loaded.requests[index]?.error) throw loaded.requests[index].error;
    if (!sameRequest(previous, loaded.requests[index])) {
      installFile(state, loaded, null);
      state.notice = { key: 'requestChanged' };
      return;
    }
    state.requests = loaded.requests;
    await writes.get(state.project)?.catch(() => {});
    if (controller.signal.aborted) return;
    const saved = await config();
    if (saved.active !== environmentId) throw new ClientError('requestChanged');
    const environment = saved.environments.find(item => item.id === saved.active);
    const ordinary = new Map(environment.variables);
    const hidden = new Map();
    for (const name of environment.secretNames) {
      const value = await secrets.get(secretKey(state.root, environment.id, name));
      if (typeof value === 'string' && value) hidden.set(name, value);
    }
    const request = prepareRequest(loaded.requests[index], ordinary, hidden);
    const seconds = Number(await settings.get('api-client.timeout')) || 30;
    if (controller.signal.aborted) return;
    const timeout = AbortSignal.timeout(Math.round(Math.min(120, Math.max(1, seconds)) * 1000));
    const signal = AbortSignal.any([controller.signal, timeout]);
    const replacement = i18n.t('redacted');
    const response = await executeRequest(request, { signal, replacement });
    if (state.running !== controller || signal.aborted) return;
    const redact = createRedactor(request.usedSecrets, replacement);
    state.result = {
      id: randomUUID(), response, redact, replacement,
      request: {
        method: request.method, url: shareUrl(request.url, redact, replacement), line: request.line,
        headers: safeHeaders(request.headers, redact, replacement), body: redact(request.body ?? ''),
      },
    };
  } catch (error) {
    if (state.running === controller) state.notice = publicError(error);
  } finally {
    if (state.running === controller) state.running = null;
    invalidate(window);
  }
}

function changeActive(projectRoot) {
  for (const [window, state] of sessions) {
    if (state.project !== projectRoot) continue;
    clearResult(state);
    invalidate(window);
  }
}

async function editEnvironment(state, args) {
  let activeChanged = false;
  await updateConfig(state.project, async (saved, undo) => {
    const { action, id } = args;
    const environment = saved.environments.find(item => item.id === id);
    if (action !== 'add' && !environment) throw new ClientError('missingEnvironment');

    if (action === 'activate') {
      activeChanged = saved.active !== id;
      return { ...saved, active: id };
    }

    if (action === 'add' || action === 'rename') {
      const name = typeof args.name === 'string' ? args.name.trim() : '';
      if (!name || name.length > 80) throw new ClientError('invalidEnvironment');
      if (saved.environments.some(item => item.id !== id && (item.name ?? i18n.t('local')).toLowerCase() === name.toLowerCase())) {
        throw new ClientError('duplicateEnvironment');
      }
      if (action === 'add') {
        const created = newEnvironment(name);
        activeChanged = true;
        return { ...saved, active: created.id, environments: [...saved.environments, created] };
      }
      environment.name = name;
    } else if (action === 'remove') {
      if (saved.environments.length === 1) throw new ClientError('lastEnvironment');
      for (const name of environment.secretNames) await updateSecret(secretKey(state.root, id, name), undefined, undo);
      saved.environments = saved.environments.filter(item => item.id !== id);
      activeChanged = saved.active === id;
      if (activeChanged) saved.active = saved.environments[0].id;
    } else if (action === 'setValue' || action === 'removeValue') {
      const { name, value, secret } = args;
      if (typeof name !== 'string' || !VARIABLE_NAME.test(name) || name.length > 100) throw new ClientError('invalidVariable');
      if (action === 'setValue' && (typeof value !== 'string' || value.length > 65536 || (secret && !value))) {
        throw new ClientError('invalidValue');
      }
      if (secret) {
        const key = secretKey(state.root, id, name);
        if (action === 'setValue') {
          await updateSecret(key, value, undo);
          if (!environment.secretNames.includes(name)) environment.secretNames.push(name);
        } else {
          await updateSecret(key, undefined, undo);
          environment.secretNames = environment.secretNames.filter(item => item !== name);
        }
      } else {
        const values = new Map(environment.variables);
        if (action === 'setValue') values.set(name, value);
        else values.delete(name);
        environment.variables = [...values];
      }
    } else {
      throw new ClientError('unexpectedError');
    }
    return saved;
  });
  if (activeChanged) changeActive(state.project);
  else invalidate(undefined);
}

function currentResult(state, id) {
  if (!state.result || state.result.id !== id) throw new ClientError('responseChanged');
  return state.result;
}

function shareMessage(state, { id, include = {}, fragment = '' }) {
  const { request, response, redact } = currentResult(state, id);
  const lines = [
    `${request.method} ${request.url}`,
    `${i18n.t('status')}: ${response.status} ${response.statusText} (${response.elapsed} ms)`,
    `${i18n.t('source')}: ${redact(path.basename(state.file))}:${request.line}`,
  ];
  const section = (key, value) => {
    if (value) lines.push('', i18n.t(key), value);
  };
  const formatted = headers => headers.map(([name, value]) => `${name}: ${value}`).join('\n');
  if (include.requestHeaders) section('requestHeaders', formatted(request.headers));
  if (include.responseHeaders) section('responseHeaders', formatted(response.shareHeaders));
  if (include.requestBody) section('requestBody', limitText(request.body));
  if (include.responseBody) {
    if (fragment && (typeof fragment !== 'string' || !response.body.includes(fragment))) throw new ClientError('responseChanged');
    section('responseBody', limitText(fragment || response.body));
  }
  return lines.join('\n');
}

function action(fn) {
  return async (args, context) => {
    try {
      const state = await session(context);
      return { value: await fn(state, context.window, args) };
    } catch (error) {
      return { error: publicError(error) };
    }
  };
}

export function activate(context) {
  context.subscriptions.push(
    commands.register('api-client.open', () => panels.open(panelId)),
    commands.register('api-client.open-file', async ({ paths, path: editorPath, line }, handlerContext) => {
      await panels.open(panelId);
      try {
        const state = await session(handlerContext);
        const file = editorPath || paths?.[0];
        if (file) await chooseFile(state, handlerContext.window, file, editorPath ? line : undefined);
        else await pickFile(state, handlerContext.window);
      } catch (error) {
        const issue = publicError(error);
        await notify.error(i18n.t(issue.key, issue.vars));
      }
    }),
    projects.onOpen(({ window }) => {
      discardSession(window);
      invalidate(window);
    }),
    panels.onClose(panelId, ({ window }) => discardSession(window)),
    panels.handle(panelId, {
      state: action(snapshot),
      pickFile: action(pickFile),
      select: action((state, window, { index }) => {
        if (!Number.isInteger(index) || !state.requests[index]) throw new ClientError('pickRequest');
        clearResult(state);
        state.selected = index;
        state.selectionId = randomUUID();
        invalidate(window);
      }),
      run: action(run),
      cancel: action((state, window) => {
        if (!state.running) return;
        clearResult(state);
        state.notice = { key: 'cancelled' };
        invalidate(window);
      }),
      environment: action((state, _, args) => editEnvironment(state, args)),
      shareOptions: action(async (state, _, args) => {
        currentResult(state, args.id);
        const available = (await chats.list()).map(({ id, title }) => ({ id, title }));
        return { available, message: shareMessage(state, args) };
      }),
      shareMessage: action((state, _, args) => shareMessage(state, args)),
      send: action(async (state, _, { id, chat, message }) => {
        if (typeof message !== 'string' || !message.trim()) throw new ClientError('emptyMessage');
        const available = await chats.list();
        const result = currentResult(state, id);
        if (!available.some(item => item.id === chat)) throw new ClientError('closedChat');
        if (result.redact(message) !== message) throw new ClientError('secretInMessage');
        try {
          await chats.send(chat, message);
        } catch {
          throw new ClientError('sendError');
        }
      }),
    }),
  );
}

export function deactivate() {
  for (const window of sessions.keys()) discardSession(window);
}
