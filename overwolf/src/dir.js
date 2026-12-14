// Same folder as core's wow::same_dir: no trailing separator, slashes alike, case-insensitive. Loaded by Node and by the renderer.
function sameDir(a, b) {
  const key = (p) => String(p || '').replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase();
  return !!key(a) && key(a) === key(b);
}
if (typeof module !== 'undefined') module.exports = { sameDir };
