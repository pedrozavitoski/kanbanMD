'use strict';
/* Minimal translation helper, compatible with i18next's JSON v4 format.

   The strings come from ui/locales/<lang>.json, loaded by Python and sent to
   the page (get_state / onConfig), so the UI and the app share one source.
   Keys are dotted paths ("panel.title"), {{name}} is interpolated, and
   `count` picks a plural form: key_zero (count 0, if present), then
   key_one / key_other from Intl.PluralRules, then the bare key.

   To move to i18next later: i18next.init({ lng, resources: { [lng]: { translation: strings } } })
   and replace the body of t() with i18next.t(key, vars). The locale files and
   every t() call stay as they are. */

const I18N = { lang: 'en', strings: {} };

function setStrings({ lang, strings }) {
  I18N.lang = lang;
  I18N.strings = strings || {};
  document.documentElement.lang = lang;
}

function i18nLookup(key) {
  let node = I18N.strings;
  for (const part of key.split('.')) {
    if (node == null || typeof node !== 'object' || !(part in node)) return undefined;
    node = node[part];
  }
  return node;
}

function t(key, vars = {}) {
  let value;
  if (typeof vars.count === 'number') {
    const n = vars.count;
    const cat = new Intl.PluralRules(I18N.lang).select(n);
    for (const k of [n === 0 && `${key}_zero`, `${key}_${cat}`, `${key}_other`, key].filter(Boolean)) {
      value = i18nLookup(k);
      if (typeof value === 'string') break;
    }
  } else value = i18nLookup(key);
  if (typeof value !== 'string') return key;
  return value.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, name) => (name in vars ? String(vars[name]) : m));
}

/* Static markup: data-i18n="key" sets textContent; data-i18n-<attr>="key"
   sets that attribute (aria-label, title, placeholder). */
function applyI18n(root = document) {
  root.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  for (const attr of ['aria-label', 'title', 'placeholder']) {
    root.querySelectorAll(`[data-i18n-${attr}]`).forEach(el => el.setAttribute(attr, t(el.getAttribute(`data-i18n-${attr}`))));
  }
}
