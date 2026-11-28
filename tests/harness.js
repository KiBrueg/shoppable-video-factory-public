// Мини-рантайм для юнит-тестов Code-нод и выражений n8n без запуска n8n.
// Эмулирует $input, $json, $env, $('Node'), $runIndex; Math.random можно подменить.
'use strict';
const fs = require('fs');
const path = require('path');

const WF_DIR = path.join(__dirname, '..', 'workflows');

function load(file) {
  return JSON.parse(fs.readFileSync(path.join(WF_DIR, file), 'utf8'));
}

function nodeOf(wf, name) {
  const n = wf.nodes.find(x => x.name === name);
  if (!n) throw new Error(`node "${name}" not found in ${wf.name}`);
  return n;
}

const asItems = arr => (arr || []).map(x => (x && (x.json || x.binary) ? { json: x.json ?? {}, binary: x.binary } : { json: x }));

function proxy(items, executed = true) {
  const its = asItems(items);
  return {
    first: () => its[0],
    last: () => its[its.length - 1],
    all: () => its,
    get item() { return its[0]; },
    get isExecuted() { return executed; },
  };
}

function makeDollar(nodes) {
  return ref => {
    if (!(ref in nodes)) throw new Error(`Node '${ref}' hasn't been executed`);
    return proxy(nodes[ref]);
  };
}

/**
 * Запуск Code-ноды.
 * @param {object} wf      workflow JSON
 * @param {string} name    имя Code-ноды
 * @param {object} ctx     { input: items, env, nodes: {name: items}, runIndex, random }
 * @returns результат как вернула бы нода (массив для runOnceForAllItems, массив результатов по элементам для each)
 */
function runCode(wf, name, ctx = {}) {
  const n = nodeOf(wf, name);
  const each = n.parameters.mode === 'runOnceForEachItem';
  const items = asItems(ctx.input || []);
  const M = Object.create(Math);
  if (ctx.random) M.random = ctx.random;
  // eslint-disable-next-line no-new-func
  const fn = new Function('$input', '$json', '$env', '$', '$runIndex', 'Math',
    '"use strict";\n' + n.parameters.jsCode);
  const $ = makeDollar(ctx.nodes || {});
  const env = ctx.env || {};
  const all = { first: () => items[0], all: () => items, item: items[0] };
  if (each) return items.map(item => fn({ ...all, item }, item.json, env, $, ctx.runIndex || 0, M));
  return fn(all, items[0] && items[0].json, env, $, ctx.runIndex || 0, M);
}

/** Вычисляет выражение вида "={{ ... }}" целиком (без luxon/$now). */
function evalExpr(expr, ctx = {}) {
  const body = String(expr).replace(/^=\{\{/, '').replace(/\}\}\s*$/, '');
  // eslint-disable-next-line no-new-func
  const fn = new Function('$json', '$env', '$', `"use strict"; return (${body});`);
  return fn(ctx.json || {}, ctx.env || {}, makeDollar(ctx.nodes || {}));
}

module.exports = { load, nodeOf, runCode, evalExpr, proxy };
