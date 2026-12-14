const fs = require('node:fs');
const path = require('node:path');

const LANGS = ['ru', 'en', 'de', 'fr', 'es'];

// Titles of the known flavor folders (the contract gives folder names only); else the folder name.
const FLAVOR_TITLES = {
  _retail_: 'Retail',
  _ptr_: 'PTR',
  _xptr_: 'XPTR',
  _beta_: 'Beta',
  _classic_: 'Classic',
  _classic_ptr_: 'Classic PTR',
  _classic_beta_: 'Classic Beta',
  _classic_era_: 'Classic Era',
  _classic_era_ptr_: 'Classic Era PTR',
  _anniversary_: 'Anniversary',
  _alpha_: 'Alpha',
};

// 'ru-RU' -> 'ru'; unsupported -> 'en'.
function pickLang(tag) {
  const l = String(tag || '')
    .toLowerCase()
    .split(/[-_]/)[0];
  return LANGS.includes(l) ? l : 'en';
}

function load(lang, dir = path.join(__dirname, '..', 'locales')) {
  return JSON.parse(fs.readFileSync(path.join(dir, `${lang}.json`), 'utf8'));
}

// A missing key shows as the key itself.
function t(table, key, params = {}) {
  return (table[key] ?? key).replace(/\{(\w+)\}/g, (m, k) => (k in params ? String(params[k]) : m));
}

module.exports = { LANGS, FLAVOR_TITLES, pickLang, load, t };
