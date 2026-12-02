#!/usr/bin/env node
// Browser driver for verify-rwa-wizard. Talks raw CDP (Node >= 22 global WebSocket) to the
// disposable Chrome that `verify.sh launch` started, always on the ONE pinned tab recorded in
// <run>/state/browser.json. No dependencies.
//
// Usage: cdp.mjs <command> [args]   (normally via `verify.sh browser <command> [args]`)
//   tabs                                   list page targets; exits 1 unless exactly one
//   open <path-or-url>                     navigate the pinned tab (path is joined to the app URL)
//   snapshot [--out FILE]                  accessibility tree as indented text
//   find --role R --name N [--contains]    print matching nodes (role "name" value states)
//   click --role R --name N [--contains] [--nth I]
//   fill --role R --name N --value V [--contains] [--nth I] [--delay MS]
//                                          real key events, one char per --delay (default 40ms),
//                                          then reads the DOM value back and fails on mismatch
//   value --role R --name N [--contains] [--nth I]
//   upload --role R --name N --file PATH   choose a file on a file input (e.g. button "Choose File")
//   press KEY [--times N]                  Enter Escape Tab ArrowDown ArrowUp Space Backspace ...
//   wait --role R --name N [--contains] [--gone] [--timeout MS]
//   wait-text TEXT [--gone] [--timeout MS] visible document text (innerText) contains TEXT
//   text [--out FILE]                      document.body.innerText
//   screenshot --out FILE [--full]
//   viewport --width W [--height H] | --reset   mobile emulation held until reset; reports overflow
//   eval JS                                read-only inspection; never use it to drive the app
//   record-console FILE                    (launch only) log console/exceptions/browser log as JSON lines
//   downloads                              list files Chrome wrote to <run>/evidence/downloads
//   wait-download FILE [--timeout MS]      wait until FILE is fully written to the download dir
//   first-page-target CDP_PORT             (launch only, before browser.json exists) print the
//                                          id of Chrome's first page target on 127.0.0.1
import { execFileSync, spawn } from 'node:child_process';
import {
  appendFileSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';

if (process.argv[2] === 'first-page-target') {
  // Launch uses this to pin the tab; the fetch stays in node so no shell pipes HTTP output
  // into an interpreter.
  const port = Number(process.argv[3]);
  if (!Number.isInteger(port) || port <= 0) fail('usage: cdp.mjs first-page-target CDP_PORT');
  const res = await fetch(`http://127.0.0.1:${port}/json/list`);
  if (!res.ok) fail(`CDP /json/list returned ${res.status}`);
  const page = (await res.json()).find((t) => t.type === 'page');
  if (!page) fail('chrome has no page target');
  console.log(page.id);
  process.exit(0);
}

const STATE_FILE = process.env.RWA_VERIFY_BROWSER_STATE;
if (!STATE_FILE) fail('RWA_VERIFY_BROWSER_STATE is not set; run through `verify.sh browser ...`');
let state;
try {
  state = JSON.parse(readFileSync(STATE_FILE, 'utf8'));
} catch {
  fail(`no browser state at ${STATE_FILE}; run \`verify.sh launch\` first`);
}
const BASE = `http://127.0.0.1:${state.cdpPort}`;

function fail(msg, code = 1) {
  process.stderr.write(`cdp: ${msg}\n`);
  process.exit(code);
}

function parseArgs(argv) {
  const pos = [];
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) opts[key] = true;
      else {
        opts[key] = next;
        i++;
      }
    } else pos.push(a);
  }
  return { pos, opts };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function pageTargets() {
  const res = await fetch(`${BASE}/json/list`);
  const list = await res.json();
  return list.filter((t) => t.type === 'page');
}

async function connect() {
  const targets = await pageTargets();
  const target = targets.find((t) => t.id === state.targetId);
  if (!target) fail(`pinned tab ${state.targetId} is gone; run \`verify.sh doctor\``);
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = () => reject(new Error('websocket error'));
  });
  let id = 0;
  const pending = new Map();
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(`${msg.error.message} ${msg.error.data ?? ''}`));
      else resolve(msg.result);
    }
  };
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const mid = ++id;
      pending.set(mid, { resolve, reject });
      ws.send(JSON.stringify({ id: mid, method, params }));
    });
  // Downloads land in the run's evidence dir. Re-applied on every connection because a
  // session-scoped setting does not reliably outlive the CDP session that set it.
  await send('Browser.setDownloadBehavior', {
    behavior: 'allow',
    downloadPath: state.downloadDir,
  }).catch(() =>
    send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: state.downloadDir })
  );
  return { send, close: () => ws.close(), target };
}

async function evaluate(cdp, expression) {
  const r = await cdp.send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true,
  });
  if (r.exceptionDetails)
    throw new Error(r.exceptionDetails.exception?.description ?? 'eval failed');
  return r.result.value;
}

function prop(node, name) {
  return node.properties?.find((p) => p.name === name)?.value?.value;
}

async function axNodes(cdp) {
  const { nodes } = await cdp.send('Accessibility.getFullAXTree');
  return nodes;
}

function describe(n) {
  const role = n.role?.value ?? '?';
  const name = n.name?.value ?? '';
  const parts = [`${role} "${name}"`];
  const value = n.value?.value;
  if (value !== undefined && value !== '') parts.push(`value="${value}"`);
  for (const s of [
    'focused',
    'disabled',
    'checked',
    'pressed',
    'expanded',
    'selected',
    'invalid',
  ]) {
    const v = prop(n, s);
    if (v !== undefined && v !== false && v !== 'false') parts.push(v === true ? s : `${s}=${v}`);
  }
  return parts.join(' ');
}

const SKIP_ROLES = new Set(['none', 'generic', 'InlineTextBox', 'LineBreak', 'StaticText']);

async function snapshotText(cdp) {
  const nodes = await axNodes(cdp);
  const byId = new Map(nodes.map((n) => [n.nodeId, n]));
  const root = nodes.find((n) => !n.parentId);
  const lines = [];
  // StaticText already spelled out in the enclosing control's name is noise; drop it.
  const walk = (n, depth, ctxName) => {
    if (!n) return;
    const role = n.role?.value;
    const name = n.name?.value ?? '';
    let show = !n.ignored && !(SKIP_ROLES.has(role) && !name) && role !== 'InlineTextBox';
    if (show && role === 'StaticText' && ctxName.includes(name.trim())) show = false;
    if (show && role === 'LabelText' && !name) show = false;
    if (show) lines.push(`${'  '.repeat(depth)}${describe(n)}`);
    const nextCtx = show && role !== 'StaticText' && name ? name : ctxName;
    for (const c of n.childIds ?? []) walk(byId.get(c), show ? depth + 1 : depth, nextCtx);
  };
  walk(root, 0, '');
  return lines.join('\n');
}

async function findNodes(cdp, opts) {
  if (!opts.role || opts.name === undefined) fail('need --role and --name');
  const nodes = await axNodes(cdp);
  const want = String(opts.name);
  return nodes.filter((n) => {
    if (n.ignored || n.role?.value !== opts.role) return false;
    const name = n.name?.value ?? '';
    return opts.contains ? name.toLowerCase().includes(want.toLowerCase()) : name === want;
  });
}

async function pick(cdp, opts) {
  const matches = await findNodes(cdp, opts);
  if (matches.length === 0) {
    const sameRole = (await axNodes(cdp))
      .filter((n) => !n.ignored && n.role?.value === opts.role)
      .map((n) => `  ${describe(n)}`)
      .slice(0, 40);
    fail(
      `no ${opts.role} named "${opts.name}". ${opts.role} nodes on the page:\n${sameRole.join('\n')}`
    );
  }
  if (matches.length > 1 && opts.nth === undefined)
    fail(
      `${matches.length} ${opts.role} nodes named "${opts.name}"; pass --nth:\n${matches
        .map((n, i) => `  [${i}] ${describe(n)}`)
        .join('\n')}`
    );
  const n = matches[Number(opts.nth ?? 0)];
  if (!n) fail(`--nth ${opts.nth} out of range (${matches.length} matches)`);
  if (n.backendDOMNodeId === undefined) fail(`node ${describe(n)} has no DOM node`);
  return n;
}

async function centerOf(cdp, backendNodeId) {
  await cdp.send('DOM.scrollIntoViewIfNeeded', { backendNodeId }).catch(() => {});
  await sleep(50);
  const { model } = await cdp.send('DOM.getBoxModel', { backendNodeId });
  const q = model.border;
  return { x: (q[0] + q[2] + q[4] + q[6]) / 4, y: (q[1] + q[3] + q[5] + q[7]) / 4 };
}

async function mouseClick(cdp, x, y) {
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mousePressed',
    x,
    y,
    button: 'left',
    clickCount: 1,
  });
  await cdp.send('Input.dispatchMouseEvent', {
    type: 'mouseReleased',
    x,
    y,
    button: 'left',
    clickCount: 1,
  });
}

const KEYS = {
  Enter: { key: 'Enter', code: 'Enter', keyCode: 13, text: '\r' },
  Escape: { key: 'Escape', code: 'Escape', keyCode: 27 },
  Tab: { key: 'Tab', code: 'Tab', keyCode: 9 },
  Backspace: { key: 'Backspace', code: 'Backspace', keyCode: 8 },
  Delete: { key: 'Delete', code: 'Delete', keyCode: 46 },
  Space: { key: ' ', code: 'Space', keyCode: 32, text: ' ' },
  ArrowDown: { key: 'ArrowDown', code: 'ArrowDown', keyCode: 40 },
  ArrowUp: { key: 'ArrowUp', code: 'ArrowUp', keyCode: 38 },
  ArrowLeft: { key: 'ArrowLeft', code: 'ArrowLeft', keyCode: 37 },
  ArrowRight: { key: 'ArrowRight', code: 'ArrowRight', keyCode: 39 },
  Home: { key: 'Home', code: 'Home', keyCode: 36 },
  End: { key: 'End', code: 'End', keyCode: 35 },
};

async function pressKey(cdp, name) {
  const k = KEYS[name];
  if (!k) fail(`unknown key ${name}; known: ${Object.keys(KEYS).join(' ')}`);
  await cdp.send('Input.dispatchKeyEvent', {
    type: k.text ? 'keyDown' : 'rawKeyDown',
    key: k.key,
    code: k.code,
    windowsVirtualKeyCode: k.keyCode,
    ...(k.text ? { text: k.text } : {}),
  });
  await cdp.send('Input.dispatchKeyEvent', {
    type: 'keyUp',
    key: k.key,
    code: k.code,
    windowsVirtualKeyCode: k.keyCode,
  });
}

async function typeChar(cdp, ch) {
  const upper = ch.length === 1 && /[A-Z]/.test(ch);
  const code = /[a-z]/i.test(ch) ? `Key${ch.toUpperCase()}` : /[0-9]/.test(ch) ? `Digit${ch}` : '';
  const keyCode = /[a-z0-9]/i.test(ch) ? ch.toUpperCase().charCodeAt(0) : 0;
  const base = { key: ch, code, windowsVirtualKeyCode: keyCode, modifiers: upper ? 8 : 0 };
  await cdp.send('Input.dispatchKeyEvent', {
    type: 'keyDown',
    text: ch,
    unmodifiedText: ch,
    ...base,
  });
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
}

async function domValue(cdp, backendNodeId) {
  const { object } = await cdp.send('DOM.resolveNode', { backendNodeId });
  const r = await cdp.send('Runtime.callFunctionOn', {
    objectId: object.objectId,
    functionDeclaration:
      'function(){ return "value" in this ? String(this.value) : (this.isContentEditable ? this.innerText : null); }',
    returnByValue: true,
  });
  return r.result.value;
}

async function focusedBackendId(cdp) {
  const nodes = await axNodes(cdp);
  return nodes.find((n) => prop(n, 'focused') === true)?.backendDOMNodeId;
}

async function waitFor(check, timeoutMs, what) {
  const start = Date.now();
  for (;;) {
    if (await check()) return;
    if (Date.now() - start > timeoutMs)
      fail(`timed out after ${timeoutMs}ms waiting for ${what}`, 2);
    await sleep(200);
  }
}

const { pos, opts } = parseArgs(process.argv.slice(2));
const cmd = pos[0];
const timeout = Number(opts.timeout ?? 15000);

if (cmd === 'record-console') {
  // Long-lived (started by `verify.sh launch`, stopped by cleanup): appends every console
  // message, uncaught exception and browser log entry of the pinned tab to FILE as JSON lines.
  const file = pos[1];
  if (!file) fail('usage: record-console FILE');
  const targets = await pageTargets();
  const target = targets.find((t) => t.id === state.targetId);
  if (!target) fail(`pinned tab ${state.targetId} is gone`);
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  const write = (entry) =>
    appendFileSync(file, `${JSON.stringify({ t: new Date().toISOString(), ...entry })}\n`);
  ws.onopen = () => {
    let id = 0;
    for (const method of ['Runtime.enable', 'Log.enable'])
      ws.send(JSON.stringify({ id: ++id, method }));
  };
  ws.onmessage = (ev) => {
    const { method, params } = JSON.parse(ev.data);
    if (method === 'Runtime.consoleAPICalled') {
      const text = params.args
        .map((a) => (a.value !== undefined ? String(a.value) : (a.description ?? a.type)))
        .join(' ');
      const top = params.stackTrace?.callFrames?.[0];
      write({
        source: 'console',
        level: params.type,
        text,
        url: top ? `${top.url}:${top.lineNumber + 1}` : undefined,
      });
    } else if (method === 'Runtime.exceptionThrown') {
      const d = params.exceptionDetails;
      write({
        source: 'exception',
        level: 'error',
        text: d.exception?.description ?? d.text,
        url: d.url,
      });
    } else if (method === 'Log.entryAdded') {
      const e = params.entry;
      write({ source: `log:${e.source}`, level: e.level, text: e.text, url: e.url });
    }
  };
  ws.onclose = () => process.exit(0);
  await new Promise(() => {});
}

if (cmd === 'viewport-hold') {
  // Internal: holds a device-metrics override on the pinned tab until killed.
  const [width, height] = [Number(pos[1]), Number(pos[2])];
  const holder = await connect();
  await holder.send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 2,
    mobile: true,
  });
  await holder.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await new Promise(() => {});
}

if (cmd === 'tabs') {
  const targets = await pageTargets();
  for (const t of targets) console.log(`${t.id === state.targetId ? '*' : ' '} ${t.id} ${t.url}`);
  process.exit(targets.length === 1 && targets[0].id === state.targetId ? 0 : 1);
}

const cdp = await connect();
try {
  await cdp.send('DOM.enable');
  await cdp.send('Accessibility.enable');
  switch (cmd) {
    case 'open': {
      const dest = pos[1] ?? '/';
      const url = /^https?:/.test(dest)
        ? dest
        : `${state.appUrl}${dest.startsWith('/') ? '' : '/'}${dest}`;
      await cdp.send('Page.enable');
      await cdp.send('Page.navigate', { url });
      await waitFor(
        async () => (await evaluate(cdp, 'document.readyState')) === 'complete',
        timeout,
        'load'
      );
      console.log(`opened ${await evaluate(cdp, 'location.href')}`);
      break;
    }
    case 'snapshot': {
      const text = await snapshotText(cdp);
      if (opts.out) {
        mkdirSync(dirname(opts.out), { recursive: true });
        writeFileSync(opts.out, `${await evaluate(cdp, 'location.href')}\n${text}\n`);
        console.log(`wrote ${opts.out}`);
      } else console.log(text);
      break;
    }
    case 'find': {
      for (const n of await findNodes(cdp, opts)) console.log(describe(n));
      break;
    }
    case 'click': {
      const n = await pick(cdp, opts);
      const { x, y } = await centerOf(cdp, n.backendDOMNodeId);
      await mouseClick(cdp, x, y);
      await sleep(150);
      console.log(`clicked ${describe(n)}`);
      break;
    }
    case 'fill': {
      if (opts.value === undefined) fail('need --value');
      const value = String(opts.value === true ? '' : opts.value);
      const delay = Number(opts.delay ?? 40);
      const n = await pick(cdp, opts);
      const { x, y } = await centerOf(cdp, n.backendDOMNodeId);
      await mouseClick(cdp, x, y);
      await sleep(100);
      // Clear with real edit commands so framework listeners see the change.
      await cdp.send('Input.dispatchKeyEvent', {
        type: 'rawKeyDown',
        key: 'a',
        code: 'KeyA',
        commands: ['selectAll'],
      });
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'a', code: 'KeyA' });
      await pressKey(cdp, 'Backspace');
      for (const ch of value) {
        await typeChar(cdp, ch);
        await sleep(delay);
      }
      await sleep(250);
      const actual = await domValue(cdp, n.backendDOMNodeId);
      if (actual !== value)
        fail(
          `field "${opts.name}" holds "${actual}" after typing "${value}" (dropped keystrokes? retry with --delay 80)`,
          3
        );
      console.log(`filled ${opts.role} "${n.name?.value}" = "${actual}"`);
      break;
    }
    case 'upload': {
      // The file-chooser path: sets files on the <input type=file> node the AX tree names
      // (e.g. button "Choose File"), as picking them in the OS dialog would.
      if (!opts.file) fail('need --file PATH (absolute, or relative to the evidence dir)');
      const n = await pick(cdp, opts);
      const file = opts.file.startsWith('/') ? opts.file : join(process.cwd(), opts.file);
      statSync(file);
      await cdp.send('DOM.setFileInputFiles', { files: [file], backendNodeId: n.backendDOMNodeId });
      await sleep(300);
      console.log(`uploaded ${file} via ${describe(n)}`);
      break;
    }
    case 'value': {
      const n = await pick(cdp, opts);
      console.log(await domValue(cdp, n.backendDOMNodeId));
      break;
    }
    case 'press': {
      const times = Number(opts.times ?? 1);
      for (let i = 0; i < times; i++) {
        await pressKey(cdp, pos[1]);
        await sleep(80);
      }
      const f = await focusedBackendId(cdp);
      console.log(`pressed ${pos[1]} x${times}${f ? '' : ' (focus on document)'}`);
      break;
    }
    case 'wait': {
      await waitFor(
        async () => (await findNodes(cdp, opts)).length > 0 !== Boolean(opts.gone),
        timeout,
        `${opts.role} "${opts.name}"${opts.gone ? ' to disappear' : ''}`
      );
      console.log(`ok ${opts.role} "${opts.name}"${opts.gone ? ' gone' : ' present'}`);
      break;
    }
    case 'wait-text': {
      const text = pos[1];
      await waitFor(
        async () =>
          (await evaluate(cdp, 'document.body.innerText')).includes(text) !== Boolean(opts.gone),
        timeout,
        `text "${text}"${opts.gone ? ' to disappear' : ''}`
      );
      console.log(`ok text "${text}"${opts.gone ? ' gone' : ' present'}`);
      break;
    }
    case 'text': {
      const t = await evaluate(cdp, 'document.body.innerText');
      if (opts.out) {
        mkdirSync(dirname(opts.out), { recursive: true });
        writeFileSync(opts.out, t);
        console.log(`wrote ${opts.out}`);
      } else console.log(t);
      break;
    }
    case 'screenshot': {
      if (!opts.out) fail('need --out FILE');
      await cdp.send('Page.enable');
      const r = await cdp.send('Page.captureScreenshot', {
        format: 'png',
        captureBeyondViewport: Boolean(opts.full),
      });
      mkdirSync(dirname(opts.out), { recursive: true });
      writeFileSync(opts.out, Buffer.from(r.data, 'base64'));
      console.log(`wrote ${opts.out}`);
      break;
    }
    case 'viewport': {
      // Phone/tablet widths: headless Chrome will not size a window below ~500px, and a device
      // metrics override is cleared when its CDP session closes. So a detached holder process
      // keeps one session open with the override until `viewport --reset` or cleanup.
      const pidFile = join(dirname(STATE_FILE), 'viewport.pid');
      // Kill the previous holder only if the pid still runs viewport-hold: an empty or stale
      // file must never signal pid 0 (the whole process group) or a recycled pid.
      try {
        const pid = Number(readFileSync(pidFile, 'utf8').trim());
        if (Number.isInteger(pid) && pid > 1) {
          const cmd = execFileSync('ps', ['-o', 'command=', '-p', String(pid)], {
            encoding: 'utf8',
          });
          if (cmd.includes('viewport-hold')) process.kill(pid, 'SIGTERM');
        }
      } catch {}
      try {
        unlinkSync(pidFile);
      } catch {}
      if (!opts.reset) {
        const width = Number(opts.width);
        const height = Number(opts.height ?? 844);
        if (!width) fail('usage: viewport --width W [--height H] | viewport --reset');
        const child = spawn(
          process.execPath,
          [process.argv[1], 'viewport-hold', String(width), String(height)],
          {
            detached: true,
            stdio: 'ignore',
            env: process.env,
          }
        );
        child.unref();
        writeFileSync(pidFile, String(child.pid));
      }
      await sleep(1200);
      const m = await evaluate(
        cdp,
        '({inner: innerWidth, scroll: document.documentElement.scrollWidth, height: innerHeight})'
      );
      console.log(
        `viewport ${m.inner}x${m.height}; page scrollWidth ${m.scroll}${m.scroll > m.inner ? ' (HORIZONTAL OVERFLOW)' : ''}`
      );
      break;
    }
    case 'eval': {
      console.log(JSON.stringify(await evaluate(cdp, pos[1]), null, 2));
      break;
    }
    case 'wait-download': {
      // Waits until FILE exists in the download dir and Chrome has finished writing it.
      const file = pos[1];
      if (!file) fail('usage: wait-download FILE [--timeout MS]');
      const done = () => {
        const names = readdirSync(state.downloadDir);
        return names.includes(file) && !names.some((n) => n.endsWith('.crdownload'));
      };
      await waitFor(async () => done(), timeout, `download ${file}`);
      console.log(
        `${statSync(join(state.downloadDir, file)).size}\t${join(state.downloadDir, file)}`
      );
      break;
    }
    case 'downloads': {
      const dir = state.downloadDir;
      for (const f of readdirSync(dir))
        console.log(`${statSync(join(dir, f)).size}\t${join(dir, f)}`);
      break;
    }
    default:
      fail(`unknown command "${cmd ?? ''}"; see the header of ${process.argv[1]}`);
  }
} catch (e) {
  fail(e instanceof Error ? e.message : String(e));
} finally {
  cdp.close();
}
