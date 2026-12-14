const path = require('node:path');

// Order: env WOW_TOOLS_EXE (an explicit setting never falls through) -> packaged resources -> dev checkout build.
function resolveExe({ env, resourcesPath, isPackaged, devDir, exists }) {
  if (env.WOW_TOOLS_EXE) {
    const p = env.WOW_TOOLS_EXE;
    return exists(p) ? { path: p } : { tried: [p] };
  }
  const candidates = [];
  if (isPackaged) candidates.push(path.join(resourcesPath, 'wow-tools.exe'));
  candidates.push(path.join(devDir, '..', 'target', 'release', 'wow-tools.exe'));
  const tried = [];
  for (const c of candidates) {
    if (exists(c)) return { path: c };
    tried.push(c);
  }
  return { tried };
}

module.exports = { resolveExe };
