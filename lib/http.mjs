import { validateHeaderName, validateHeaderValue } from 'node:http';

export const VARIABLE_NAME = /^[A-Za-z][A-Za-z0-9_]*$/;
const placeholder = /\{\{([^{}]*)\}\}/g;
const methods = new Set(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']);
const responseLimit = 1024 * 1024;
const privateHeaders = new Set(['authorization', 'proxy-authorization', 'cookie', 'set-cookie', 'x-api-key']);
const binaryTypes = /^(?:image\/(?!svg\+xml)|audio\/|video\/|font\/|application\/(?:octet-stream|pdf|zip|gzip|wasm)\b)/i;
const tlsCodes = /^(?:ERR_TLS|CERT_|UNABLE_TO_|DEPTH_ZERO_|SELF_SIGNED_)/;

export class ClientError extends Error {
  constructor(key, vars = {}, line) {
    super(key);
    this.key = key;
    this.vars = vars;
    this.line = line;
  }
}

function parseBlock(lines, offset) {
  const request = lines.findIndex(line => line.trim() && !line.trimStart().startsWith('#'));
  if (request === -1) return null;
  const line = offset + request + 1;
  const startLine = Math.max(1, offset);
  const match = /^(\S+)\s+(\S+)$/.exec(lines[request].trim());
  if (!match || !methods.has(match[1].toUpperCase())) {
    return { line, startLine, error: new ClientError('invalidRequest', {}, line) };
  }

  return { line, startLine, method: match[1].toUpperCase(), url: match[2], lines, request };
}

export function parseRequests(source) {
  const requests = [];
  let block = [];
  let offset = 0;
  const lines = source.replace(/^\uFEFF/, '').split(/\r?\n/);
  for (const [index, line] of lines.entries()) {
    if (line.trim() !== '###') {
      block.push(line);
      continue;
    }
    const request = parseBlock(block, offset);
    if (request) requests.push(request);
    block = [];
    offset = index + 1;
  }
  const last = parseBlock(block, offset);
  if (last) requests.push(last);
  return requests;
}

export function sameRequest(previous, current) {
  return Boolean(previous?.lines && current?.lines && previous.lines.length === current.lines.length
    && previous.lines.every((part, index) => part === current.lines[index]));
}

function substitute(text, variables, secretValues, usedSecrets, line) {
  return text.replace(placeholder, (_, name, offset) => {
    const location = line + text.slice(0, offset).split('\n').length - 1;
    const secret = name.startsWith('secret.');
    const key = secret ? name.slice(7) : name;
    if (!VARIABLE_NAME.test(key)) throw new ClientError('invalidVariable', {}, location);
    if (secret && !secretValues) throw new ClientError('secretOnlyInHeader', {}, location);
    const values = secret ? secretValues : variables;
    if (!values.has(key)) {
      throw new ClientError(secret ? 'missingSecret' : 'missingVariable', { name: key }, location);
    }
    const value = values.get(key);
    if (secret) usedSecrets.add(value);
    return value;
  });
}

export function prepareRequest(block, variables, secretValues) {
  if (!block) throw new ClientError('pickRequest');
  if (block.error) throw block.error;
  const { method, line } = block;
  const usedSecrets = new Set();
  const destination = substitute(block.url, variables, null, usedSecrets, line);
  let url;
  try {
    if (!/^https?:\/\//i.test(destination) || /[\s\u0000-\u001f]/u.test(destination)) throw new Error();
    url = new URL(destination);
    if (url.username || url.password) throw new Error();
  } catch {
    throw new ClientError('invalidUrl', {}, line);
  }

  const headerLines = block.lines.slice(block.request + 1);
  const separator = headerLines.findIndex(value => !value.trim());
  const headers = [];
  const names = new Set();
  for (const [index, header] of (separator < 0 ? headerLines : headerLines.slice(0, separator)).entries()) {
    const headerLine = line + index + 1;
    const colon = header.indexOf(':');
    if (colon < 1) throw new ClientError('invalidHeader', {}, headerLine);
    const name = header.slice(0, colon);
    const lower = name.toLowerCase();
    if (names.has(lower)) throw new ClientError('duplicateHeader', {}, headerLine);
    const value = substitute(header.slice(colon + 1).trim(), variables, secretValues, usedSecrets, headerLine);
    try {
      validateHeaderName(name);
      validateHeaderValue(name, value);
      // The HTTP implementation manages framing and connection headers.
      if (/^(?:content-length|transfer-encoding|host|connection|upgrade|expect|trailer)$/i.test(name)) throw new Error();
    } catch {
      throw new ClientError('invalidHeader', {}, headerLine);
    }
    headers.push([name, value]);
    names.add(lower);
  }

  const bodyLine = line + separator + 2;
  const rawBody = separator < 0 ? '' : headerLines.slice(separator + 1).join('\n');
  let body;
  if (rawBody.trim()) {
    if (method === 'GET' || method === 'HEAD') throw new ClientError('bodyNotAllowed', {}, bodyLine);
    body = substitute(rawBody, variables, null, usedSecrets, bodyLine);
    try {
      JSON.parse(body);
    } catch {
      throw new ClientError('invalidJson', {}, bodyLine);
    }
    if (!names.has('content-type')) headers.push(['Content-Type', 'application/json']);
  }
  return { method, url, headers, body, line, usedSecrets };
}

export function createRedactor(values, replacement) {
  const secrets = [...new Set(values)].filter(Boolean).sort((a, b) => b.length - a.length);
  const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const source = secrets.map(escape).join('|');
  const pattern = source ? new RegExp(escape(replacement) + '|' + source, 'g') : null;
  return (value, truncated = false) => {
    if (!pattern) return value;
    let tail = 0;
    if (truncated) {
      for (const secret of secrets) {
        for (let size = Math.min(value.length, secret.length - 1); size > tail; size--) {
          if (value.endsWith(secret.slice(0, size))) {
            tail = size;
            break;
          }
        }
      }
    }
    const withTail = tail ? new RegExp(pattern.source + '|' + escape(value.slice(-tail)) + '$', 'g') : pattern;
    return value.replace(withTail, () => replacement);
  };
}

function redactJson(value, redact, layout, depth = 1) {
  layout.depth = Math.max(layout.depth, depth);
  if (typeof value === 'string') return redact(value);
  if (Array.isArray(value)) return value.map(item => redactJson(item, redact, layout, depth + 1));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [
      redact(key), redactJson(item, redact, layout, depth + 1),
    ]));
  }
  const original = String(value);
  const redacted = redact(original);
  return original === redacted ? value : redacted;
}

function formatBody(text, truncated, redact) {
  if (!truncated) {
    try {
      const layout = { depth: 0 };
      const json = redactJson(JSON.parse(text), redact, layout);
      const indent = text.length * layout.depth <= responseLimit * 2 ? 2 : 0;
      return JSON.stringify(json, null, indent);
    } catch {
      // Keep plain text intact and still catch encoded values in complete JSON string tokens.
      text = text.replace(/"(?:[^"\\\u0000-\u001f]|\\(?:["\\/bfnrt]|u[0-9a-f]{4}))*"/gi, quoted => {
        const decoded = JSON.parse(quoted);
        const safe = redact(decoded);
        return safe === decoded ? quoted : JSON.stringify(safe);
      });
    }
  }
  return redact(text, truncated);
}

async function readBody(stream) {
  if (!stream) return { bytes: Buffer.alloc(0), truncated: false };
  const reader = stream.getReader();
  const chunks = [];
  let length = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return { bytes: Buffer.concat(chunks, length), truncated: false };
      const count = Math.min(value.byteLength, responseLimit - length);
      if (count) chunks.push(Buffer.from(value.subarray(0, count)));
      length += count;
      if (count < value.byteLength) {
        await reader.cancel();
        return { bytes: Buffer.concat(chunks, length), truncated: true };
      }
    }
  } finally {
    reader.releaseLock();
  }
}

export function safeHeaders(headers, redact, replacement) {
  return headers.map(([name, value]) => [
    redact(name), privateHeaders.has(name.toLowerCase()) && replacement ? replacement : redact(value),
  ]);
}

export async function executeRequest(request, { signal, replacement, fetchImpl = fetch }) {
  const started = performance.now();
  const redact = createRedactor(request.usedSecrets, replacement);
  try {
    const response = await fetchImpl(request.url, {
      method: request.method, headers: request.headers, body: request.body, redirect: 'manual', signal,
    });
    const { bytes, truncated } = await readBody(response.body);
    const elapsed = Math.round(performance.now() - started);
    const contentType = response.headers.get('content-type') || '';
    const charset = /charset\s*=\s*["']?([^;"'\s]+)/i.exec(contentType)?.[1] || 'utf-8';
    let decoder;
    try {
      decoder = new TextDecoder(charset);
    } catch {
      decoder = new TextDecoder();
    }
    const text = decoder.decode(bytes, { stream: truncated });
    const binary = Boolean(bytes.length && (binaryTypes.test(contentType) || text.includes('\u0000')));
    const headers = [...response.headers];
    return {
      status: response.status, statusText: redact(response.statusText), elapsed, truncated, binary,
      contentType: redact(contentType), body: binary ? '' : formatBody(text, truncated, redact),
      headers: safeHeaders(headers, redact),
      shareHeaders: safeHeaders(headers, redact, replacement),
    };
  } catch (error) {
    if (signal.aborted) throw new ClientError(signal.reason?.name === 'TimeoutError' ? 'timedOut' : 'cancelled');
    if (tlsCodes.test(error.cause?.code || error.code || '')) throw new ClientError('certificateError');
    throw new ClientError('connectionError');
  }
}

export function shareUrl(url, redact, replacement) {
  const query = url.search ? '?' + [...url.searchParams.keys()]
    .map(name => encodeURIComponent(name) + '=' + replacement).join('&') : '';
  return redact(url.origin + url.pathname + query);
}

export function limitText(text, bytes = 4096) {
  const buffer = Buffer.from(text);
  return buffer.length > bytes ? new TextDecoder().decode(buffer.subarray(0, bytes), { stream: true }) : text;
}
