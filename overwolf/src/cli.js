const { spawn } = require('node:child_process');

const QUIET_TIMEOUT_MS = 30000;

// stdout of a one-shot `--json` command + exit code -> a result or an error object. No JSON = crash (docs/cli-json.md).
function parseEnvelope(stdout, exitCode) {
  const lines = String(stdout)
    .split(/\r?\n/)
    .filter((l) => l.trim() !== '');
  if (lines.length !== 1) return { ok: false, kind: 'crash' };
  let o;
  try {
    o = JSON.parse(lines[0]);
  } catch {
    return { ok: false, kind: 'crash' };
  }
  if (!o || o.v !== 1) return { ok: false, kind: 'crash' };
  if (o.type === 'result' && exitCode === 0) return { ok: true, data: o.data };
  if (o.type === 'error' && o.error && (exitCode === 1 || exitCode === 2)) {
    return { ok: false, kind: 'error', code: String(o.error.code), params: o.error.params || {}, data: o.data };
  }
  return { ok: false, kind: 'crash' };
}

// args are fixed by main.js, never by the renderer. `prefixArgs` is the test seam (`node fake.js`).
function runJson(args, { exe, prefixArgs = [], env = process.env, timeoutMs = 0 }) {
  const cfg = env.WOW_TOOLS_CONFIG ? ['--config', env.WOW_TOOLS_CONFIG] : [];
  return new Promise((resolve) => {
    let timer = null;
    let timedOut = false;
    let done = false;
    const finish = (r) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(r);
    };
    let child;
    try {
      child = spawn(exe, [...prefixArgs, ...cfg, '--json', ...args], { shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env });
    } catch {
      return finish({ ok: false, kind: 'spawn' });
    }
    let out = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.resume(); // drained, never shown
    child.on('error', () => finish({ ok: false, kind: 'spawn' }));
    child.on('close', (code) => finish(timedOut ? { ok: false, kind: 'timeout' } : parseEnvelope(out, code)));
    if (timeoutMs > 0) {
      timer = setTimeout(() => {
        timedOut = true;
        child.kill();
      }, timeoutMs);
    }
  });
}

module.exports = { parseEnvelope, runJson, QUIET_TIMEOUT_MS };
