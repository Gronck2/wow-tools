const test = require('node:test');
const assert = require('node:assert');
const { sameDir } = require('../src/dir');

test('sameDir: equal ignoring case, slashes and a trailing one; a prefix is not equal', () => {
  assert.ok(sameDir('C:\\Games\\WoW\\_classic_\\', 'c:/games/wow/_classic_'));
  assert.ok(!sameDir('C:\\Games\\WoW\\_classic_era_', 'C:\\Games\\WoW\\_classic_'));
  assert.ok(!sameDir('', ''));
  assert.ok(!sameDir(null, 'C:\\x'));
});
