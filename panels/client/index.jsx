import { useCallback, useEffect, useRef, useState } from 'react';
import { useExtension, useStellar, useT } from 'stellar';
import { Button, CopyButton, Icon, Kbd } from 'stellar/ui';
import './panel.css';

const example = 'GET http://localhost:3000/api/health\n\n###\nPOST http://localhost:3000/api/items\nContent-Type: application/json\n\n{\n  "name": "Voorbeeld"\n}';

function Notice({ issue, file, openSource, retry }) {
  const t = useT();
  if (!issue) return null;
  const location = issue.line ? [file, t('line', { line: issue.line })].filter(Boolean).join(' · ') : '';
  const canRetry = retry && ['connectionError', 'timedOut'].includes(issue.key);
  return (
    <div className="api-client-notice" data-quiet={issue.key === 'cancelled'} role="status">
      {location && (file
        ? <button type="button" className="api-client-location api-client-source-link"
          onClick={() => openSource(issue.line)}>{location}</button>
        : <span className="api-client-location">{location}</span>)}
      <div className="api-client-notice-body">
        <span>{t(issue.key, issue.vars)}</span>
        {canRetry && <Button size="xs" icon="RotateCw" onClick={retry}>{t('retry')}</Button>}
      </div>
    </div>
  );
}

function EnvironmentSelect({ snapshot, action }) {
  const t = useT();
  return (
    <select aria-label={t('environment')} value={snapshot.active}
      onChange={event => action('environment', { action: 'activate', id: event.target.value })}>
      {snapshot.environments.map(environment => (
        <option key={environment.id} value={environment.id}>{environment.name ?? t('local')}</option>
      ))}
    </select>
  );
}

function Environments({ snapshot, action, close }) {
  const t = useT();
  const stellar = useStellar();
  const current = snapshot.environments.find(item => item.id === snapshot.active);
  const [nameForm, setNameForm] = useState(null);
  const [variable, setVariable] = useState({ name: '', value: '', secret: false });
  const [busy, setBusy] = useState(false);

  async function save(change, onSuccess) {
    setBusy(true);
    try {
      if (await action('environment', change)) onSuccess?.();
    } finally {
      setBusy(false);
    }
  }

  async function removeEnvironment() {
    if (await stellar.dialogs.confirm({
      title: t('removeEnvironment'), subtitle: t('removeEnvironmentHelp'), confirm: t('remove'), destructive: true,
    })) await save({ action: 'remove', id: current.id });
  }

  async function removeVariable(name, secret) {
    if (await stellar.dialogs.confirm({
      title: t('removeVariable', { name }), confirm: t('remove'), destructive: true,
    })) await save({ action: 'removeValue', id: current.id, name, secret });
  }

  return (
    <div className="api-client-settings">
      <div className="api-client-section-head">
        <h2>{t('environments')}</h2>
        <Button size="sm" onClick={close}>{t('back')}</Button>
      </div>
      <div className="api-client-actions">
        <EnvironmentSelect snapshot={snapshot} action={action} />
        <Button size="sm" disabled={busy} onClick={() => setNameForm({ action: 'add', name: '' })}>{t('addEnvironment')}</Button>
        <Button size="sm" disabled={busy} onClick={() => setNameForm({ action: 'rename', name: current.name ?? t('local') })}>{t('rename')}</Button>
        <Button size="sm" disabled={busy || snapshot.environments.length < 2} onClick={removeEnvironment}>{t('remove')}</Button>
      </div>
      {nameForm && (
        <form className="api-client-actions" onSubmit={event => {
          event.preventDefault();
          save({ ...nameForm, id: nameForm.action === 'rename' ? current.id : undefined }, () => setNameForm(null));
        }}>
          <input autoFocus aria-label={t('environmentName')} placeholder={t('environmentName')} maxLength={80}
            value={nameForm.name} onChange={event => setNameForm({ ...nameForm, name: event.target.value })} required />
          <Button type="submit" size="sm" variant="default" disabled={busy}>{t('save')}</Button>
          <Button type="button" size="sm" onClick={() => setNameForm(null)}>{t('cancel')}</Button>
        </form>
      )}
      <h3>{t('variables')}</h3>
      <p className="api-client-muted">{t('variablesHelp')}</p>
      {!current.variables.length && !current.secretNames.length && <p className="api-client-muted">{t('noVariables')}</p>}
      <div className="api-client-variables">
        {[...current.variables.map(([name, value]) => ({ name, value, secret: false })),
          ...current.secretNames.map(name => ({ name, value: '', secret: true }))].map(item => (
          <div className="api-client-variable" key={String(item.secret) + item.name}>
            <code>{item.secret ? 'secret.' : ''}{item.name}</code>
            <span className="api-client-muted">{item.secret ? t('secretSet') : item.value}</span>
            <Button size="xs" disabled={busy} onClick={() => setVariable(item)}>{t('change')}</Button>
            <Button size="xs" disabled={busy} onClick={() => removeVariable(item.name, item.secret)}>{t('remove')}</Button>
          </div>
        ))}
      </div>
      <form className="api-client-actions" onSubmit={event => {
        event.preventDefault();
        save({ action: 'setValue', id: current.id, ...variable }, () => setVariable({ name: '', value: '', secret: false }));
      }}>
        <input aria-label={t('variableName')} placeholder={t('variableName')} autoComplete="off" maxLength={100}
          value={variable.name} onChange={event => setVariable({ ...variable, name: event.target.value })} required />
        <input aria-label={t('value')} placeholder={t('value')} autoComplete="off" type={variable.secret ? 'password' : 'text'}
          value={variable.value} onChange={event => setVariable({ ...variable, value: event.target.value })} required={variable.secret} />
        <label><input type="checkbox" checked={variable.secret}
          onChange={event => setVariable({ ...variable, secret: event.target.checked, value: '' })} /> {t('secret')}</label>
        <Button type="submit" size="sm" variant="default" disabled={busy}>{t('save')}</Button>
      </form>
    </div>
  );
}

function Share({ draft, action, change, close, sent }) {
  const t = useT();
  const [busy, setBusy] = useState(false);

  async function toggle(key, enabled) {
    const include = { ...draft.include, [key]: enabled };
    setBusy(true);
    try {
      const result = await action('shareMessage', { id: draft.id, include, fragment: draft.fragment });
      if (result) change(current => ({ ...current, include, message: result.value, original: result.value }));
    } finally {
      setBusy(false);
    }
  }

  async function send(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await action('send', { id: draft.id, chat: draft.chat, message: draft.message });
      if (result) sent();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="api-client-share" onSubmit={send} aria-label={t('discuss')}>
      <div className="api-client-section-head"><h2>{t('discuss')}</h2></div>
      <p className="api-client-muted">{t('shareHelp')}</p>
      <label className="api-client-field">{t('chat')}
        <select value={draft.chat} onChange={event => change({ ...draft, chat: event.target.value })} disabled={busy}>
          <option value="">{t(draft.available.length ? 'chooseChat' : 'noChats')}</option>
          {draft.available.map(chat => <option key={chat.id} value={chat.id}>{chat.title || chat.id}</option>)}
        </select>
      </label>
      <div className="api-client-share-parts">
        {['requestHeaders', 'responseHeaders', 'requestBody', 'responseBody'].map(key => (
          <label key={key}><input type="checkbox" checked={Boolean(draft.include[key])} disabled={busy || draft.message !== draft.original}
            onChange={event => toggle(key, event.target.checked)} /> {t(key === 'responseBody' && draft.fragment ? 'responseSelection' : key)}</label>
        ))}
      </div>
      <label className="api-client-field api-client-preview">{t('preview')}
        <textarea value={draft.message} onChange={event => change({ ...draft, message: event.target.value })} disabled={busy} />
      </label>
      <div className="api-client-actions">
        <Button type="submit" size="sm" variant="default" disabled={busy || !draft.chat || !draft.message.trim()}>{t('send')}</Button>
        <Button type="button" size="sm" onClick={close}>{t('cancel')}</Button>
        {draft.message !== draft.original && <Button type="button" size="sm" onClick={() => change({ ...draft, message: draft.original })}>{t('restorePreview')}</Button>}
      </div>
    </form>
  );
}

function Response({ response, share }) {
  const t = useT();
  const [tab, setTab] = useState('body');
  const bodyRef = useRef(null);
  const headerText = response.headers.map(([name, value]) => `${name}: ${value}`).join('\n');
  const copy = tab === 'body' ? response.body : headerText;
  const discussHeaders = tab === 'headers' && response.headers.length > 0;

  function discuss() {
    if (discussHeaders) {
      share({ include: { responseHeaders: true } });
      return;
    }
    const selection = window.getSelection();
    const inBody = selection && bodyRef.current?.contains(selection.anchorNode) && bodyRef.current.contains(selection.focusNode);
    share({ fragment: inBody ? selection.toString().slice(0, 4096) : '' });
  }

  return (
    <section className="api-client-response" aria-label={t('status')}>
      <div className="api-client-response-head">
        <span className="api-client-status" data-status={Math.floor(response.status / 100)}>
          {response.status}{response.statusText ? ' ' + response.statusText : ''}
        </span>
        <span className="api-client-time">{response.elapsed} ms</span>
        <Button className="api-client-discuss" size="sm" icon="MessageSquare"
          onMouseDown={event => event.preventDefault()} onClick={discuss}>{t(discussHeaders ? 'discussHeaders' : 'discuss')}</Button>
      </div>
      <div className="api-client-tabs">
        {['body', 'headers'].map(item => <button key={item} type="button" aria-pressed={tab === item}
          onClick={() => setTab(item)}>{t(item)}</button>)}
        {copy && <CopyButton text={copy} title={t('copy')} />}
      </div>
      {response.truncated && <div className="api-client-warning" role="status">{t('truncated')}</div>}
      <div className="api-client-content" tabIndex={0}>
        {tab === 'headers' ? (
          response.headers.length ? <dl className="api-client-headers">
            {response.headers.map(([name, value], index) => <div key={index}><dt>{name}</dt><dd>{value}</dd></div>)}
          </dl> : <p className="api-client-muted">{t('noHeaders')}</p>
        ) : response.body ? <pre ref={bodyRef}>{response.body}</pre>
          : <p className="api-client-muted">{response.binary ? [t('binary'), response.contentType].filter(Boolean).join(' · ') : t('emptyBody')}</p>}
      </div>
    </section>
  );
}

export default function ApiClient() {
  const extension = useExtension();
  const stellar = useStellar();
  const t = useT();
  const [snapshot, setSnapshot] = useState(null);
  const [issue, setIssue] = useState(null);
  const [exampleOpen, setExampleOpen] = useState(false);
  const [configOpen, setConfigOpen] = useState(false);
  const [draft, setDraft] = useState(null);
  const [sent, setSent] = useState(false);
  const [starting, setStarting] = useState(false);
  const scope = useRef(null);
  const generation = useRef(0);

  const refresh = useCallback(async () => {
    const request = ++generation.current;
    try {
      const result = await extension.call('state');
      if (request !== generation.current) return;
      if (result.error) {
        setSnapshot(null);
        setIssue(result.error);
      } else {
        scope.current = result.value.window;
        setSnapshot(result.value);
      }
    } catch {
      if (request === generation.current) setIssue({ key: 'unexpectedError' });
    }
  }, [extension]);

  useEffect(() => {
    const stop = extension.on('changed', data => {
      if (data.window == null || scope.current == null || data.window === scope.current) refresh();
    });
    refresh();
    return () => {
      generation.current++;
      stop();
    };
  }, [extension, refresh]);

  const responseId = snapshot?.response?.id;
  useEffect(() => {
    setDraft(current => current?.id === responseId ? current : null);
    setSent(false);
  }, [responseId]);

  async function action(method, args) {
    setIssue(null);
    try {
      const result = await extension.call(method, args);
      if (result.error) {
        setIssue(result.error);
        return null;
      }
      return result;
    } catch {
      setIssue({ key: 'unexpectedError' });
      return null;
    }
  }

  async function openShare({ fragment = '', include = fragment ? { responseBody: true } : {} }) {
    const result = await action('shareOptions', { id: responseId, include, fragment });
    if (!result) return;
    const { available, message } = result.value;
    setSent(false);
    setDraft({ id: responseId, include, fragment, available, message, original: message, chat: available.length === 1 ? available[0].id : '' });
  }

  async function run() {
    if (!canRun) return;
    setStarting(true);
    setSent(false);
    try {
      await action('run', { selectionId: snapshot.selectionId, environmentId: snapshot.active });
    } finally {
      setStarting(false);
    }
  }

  const selected = snapshot?.requests[snapshot.selected];
  const running = Boolean(snapshot?.running);
  const activeDraft = draft?.id === responseId ? draft : null;
  const canRun = Boolean(selected && !running && !starting);
  const onMac = /Mac/i.test(navigator.platform);

  async function openSource(line) {
    try {
      await stellar.openFile(snapshot.file, line);
    } catch {
      setIssue({ key: 'cannotReadFile' });
    }
  }

  function onKeyDown(event) {
    if (!canRun || configOpen || activeDraft || event.defaultPrevented || event.repeat || event.nativeEvent.isComposing
      || event.key !== 'Enter' || event.altKey || event.shiftKey
      || !(onMac ? event.metaKey : event.ctrlKey)
      || event.target.closest('input, textarea, [contenteditable="true"]')) return;
    event.preventDefault();
    event.stopPropagation();
    run();
  }

  return (
    <main className="api-client" tabIndex={-1} onKeyDown={onKeyDown}>
      {snapshot && !configOpen && (
        <header className="api-client-toolbar">
          <div className="api-client-toolbar-row">
            <Button size="sm" icon="FolderOpen" onClick={() => action('pickFile')}>{t('openFile')}</Button>
            {snapshot.file && <button type="button" className="api-client-file api-client-source-link"
              title={t('openInEditor') + ' · ' + snapshot.file}
              onClick={() => openSource(selected?.line)}>{snapshot.file}</button>}
            <div className="api-client-environment-menu">
              <EnvironmentSelect snapshot={snapshot} action={action} />
              <Button size="sm" variant="ghost" icon="Settings" onClick={() => { setIssue(null); setConfigOpen(true); }}>{t('environments')}</Button>
            </div>
          </div>
          {snapshot.file && <>
            <div className="api-client-request-row">
              <select aria-label={t('request')} value={snapshot.selected ?? ''}
                onChange={event => { if (event.target.value !== '') action('select', { index: Number(event.target.value) }); }}>
                <option value="" disabled>{t(snapshot.requests.length ? 'pickRequest' : 'noRequests')}</option>
                {snapshot.requests.map((request, index) => (
                  <option key={index} value={index}>{request.line} · {request.method ? request.method + ' ' + request.url : t('unknownRequest')}</option>
                ))}
              </select>
              <Button size="sm" variant="default" icon="Play" disabled={!canRun} onClick={run}
                aria-keyshortcuts={onMac ? 'Meta+Enter' : 'Control+Enter'}>
                {t('run')} <span className="api-client-run-key" aria-hidden="true"><Kbd>{onMac ? '⌘↵' : 'Ctrl+Enter'}</Kbd></span>
              </Button>
              {running && <Button size="sm" onClick={() => action('cancel')}>{t('cancel')}</Button>}
            </div>
            {selected?.method && <div className="api-client-target"><span>{selected.method}</span><code>{selected.url}</code></div>}
          </>}
        </header>
      )}
      <Notice issue={issue || snapshot?.notice} file={snapshot?.file} openSource={openSource}
        retry={canRun && !configOpen && !activeDraft ? run : null} />
      {snapshot && configOpen ? <Environments key={snapshot.active} snapshot={snapshot} action={action} close={() => { setIssue(null); setConfigOpen(false); }} />
        : snapshot && (!snapshot.file ? (
          <div className="api-client-empty">
            <span className="api-client-empty-icon"><Icon name="FileCode" size={23} /></span>
            <h2>{t('emptyTitle')}</h2>
            <p>{t('emptyDescription')}</p>
            <Button size="sm" onClick={() => setExampleOpen(!exampleOpen)}>{t(exampleOpen ? 'hideExample' : 'showExample')}</Button>
            {exampleOpen && <div className="api-client-examples">
              <section className="api-client-example">
                <div className="api-client-section-head"><strong>{t('request')}</strong><CopyButton text={example} title={t('copy')} /></div>
                <pre>{example}</pre>
              </section>
              <section className="api-client-example">
                <div className="api-client-section-head"><strong>{t('exampleResponse')}</strong><span className="api-client-status" data-status="2">200 OK</span></div>
                <pre>{'{\n  "status": "ok"\n}'}</pre>
              </section>
            </div>}
          </div>
        ) : running || starting ? <p className="api-client-wait" role="status">{t('running')}</p>
          : activeDraft ? <Share draft={activeDraft} action={action} change={setDraft} close={() => { setIssue(null); setDraft(null); }}
            sent={() => { setDraft(null); setSent(true); }} />
            : snapshot.response ? <Response key={responseId} response={snapshot.response} share={openShare} />
              : !snapshot.notice && <p className="api-client-wait">{t(snapshot.requests.length ? 'ready' : 'noRequests')}</p>)}
      {sent && <p className="api-client-sent" role="status">{t('sent')}</p>}
    </main>
  );
}
