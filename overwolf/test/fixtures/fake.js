// A stand-in for wow-tools.exe, run as `node fake.js <args>` through the runJson/startWatch prefixArgs seam.
// FAKE_MODE: echo (result with the argv), out (print FAKE_OUT, exit FAKE_EXIT), hang, watch (default for `watch`).
const args = process.argv.slice(2);
const mode = process.env.FAKE_MODE || (args.includes('watch') ? 'watch' : 'out');
if (mode === 'echo') {
  console.log(JSON.stringify({ v: 1, type: 'result', command: 'x', data: { args } }));
} else if (mode === 'out') {
  if (process.env.FAKE_OUT) console.log(process.env.FAKE_OUT);
  process.exit(Number(process.env.FAKE_EXIT || 0));
} else if (mode === 'hang') {
  setInterval(() => {}, 1000);
} else if (mode === 'watch' || mode === 'busy') {
  const line = (o) => console.log(JSON.stringify({ v: 1, type: 'event', time: 't', ...o }));
  line({ event: 'started', data: { pid: process.pid, version: '0', interval_minutes: null } });
  if (mode === 'busy') line({ event: 'busy', data: { work: 'addons', manual: null } });
  process.stdin.resume();
  process.stdin.on('end', async () => {
    if (mode === 'busy') await new Promise((r) => setTimeout(r, 800)); // the job outlives stop()
    line({ event: 'stopped', data: { reason: 'stdin_closed' } });
    process.exit(0);
  });
}
