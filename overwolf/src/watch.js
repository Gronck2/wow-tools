const { spawn } = require('node:child_process');
const readline = require('node:readline');

const initial = () => ({ started: null, busy: null, progress: null, backup: null, addons: null, games: [], patch: null, error: null, stopped: false });

// Pure: one NDJSON line of `--json watch` -> the next state. Unknown events and fields are ignored.
function reduce(state, line) {
  const d = line.data || {};
  if (line.type === 'progress') return { ...state, progress: { flavor: d.flavor, kind: d.kind, percent: d.percent } };
  // before the loop starts a failure is the plain one-shot error object
  if (line.type === 'error' && line.error) {
    return { ...state, error: { source: null, code: String(line.error.code), params: line.error.params || {} }, stopped: true };
  }
  if (line.type !== 'event') return state;
  switch (line.event) {
    case 'started':
      return { ...state, started: d, error: null };
    case 'busy':
      return { ...state, busy: { work: d.work, manual: d.manual }, progress: null, error: null };
    case 'backup':
      return { ...state, busy: null, progress: null, backup: d, error: null };
    case 'addons':
      return { ...state, busy: null, progress: null, addons: d, error: null };
    case 'error': {
      const e = d.error || {};
      return { ...state, busy: null, progress: null, error: { source: d.source || null, code: String(e.code || 'failed'), params: e.params || {} } };
    }
    case 'game':
      return { ...state, games: d.state === 'closed' ? [] : d.flavors || [] };
    case 'patch':
      return { ...state, progress: null, patch: d };
    case 'stopped':
      return { ...state, busy: null, progress: null, stopped: true };
    default:
      return state;
  }
}

// onLine(parsedLine), onExit(code, stopping). stop() closes stdin, waits, then kills (unless kill:false).
function startWatch({ exe, prefixArgs = [], env = process.env, onLine, onExit, stopWaitMs = 15000 }) {
  const cfg = env.WOW_TOOLS_CONFIG ? ['--config', env.WOW_TOOLS_CONFIG] : [];
  let stopping = false;
  const child = spawn(exe, [...prefixArgs, ...cfg, '--json', 'watch'], { shell: false, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'], env });
  const exited = new Promise((resolve) => {
    child.on('error', () => {
      onExit(null, stopping);
      resolve();
    });
    child.on('close', (code) => {
      onExit(code, stopping);
      resolve();
    });
  });
  child.stdin.on('error', () => {});
  child.stderr.resume(); // a full stderr pipe would block the loop
  readline.createInterface({ input: child.stdout }).on('line', (l) => {
    try {
      onLine(JSON.parse(l));
    } catch {
      /* not JSON: skipped */
    }
  });
  return {
    pid: child.pid,
    // kill (bool or function, asked when the wait times out): false = keep waiting however long the job takes;
    // a kill would leave forced app flags and half swaps.
    async stop({ kill = true } = {}) {
      stopping = true;
      child.stdin.end();
      let t;
      const timeout = new Promise((r) => (t = setTimeout(r, stopWaitMs)));
      await Promise.race([exited, timeout]);
      clearTimeout(t);
      if (child.exitCode === null && child.signalCode === null) {
        if (!(typeof kill === 'function' ? kill() : kill)) return exited;
        child.kill();
        await exited;
      }
    },
  };
}

module.exports = { initial, reduce, startWatch };
