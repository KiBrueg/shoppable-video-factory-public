#!/usr/bin/env node
// Статический линтер workflow без зависимостей (быстрый, работает в CI и локально).
// Дополняет validate_workflows.js (тот сверяет параметры с описаниями нод n8n).
//
// Проверяет:
//  1. $('Node') в выражениях и Code-нодах ссылается на существующую ноду того же workflow;
//  2. onError — допустимое значение; у continueErrorOutput подключён error-выход (иначе ошибка теряется);
//  3. error-выход (output 1) используется только нодами с continueErrorOutput (кроме IF/Switch);
//  4. имена credentials совпадают с документированными (SVF …);
//  5. webhookId уникальны в пределах набора;
//  6. в JSON нет похожих на секреты строк (Telegram token, Google API key, sk-…, Bearer <token>);
//  7. каждый workflow (кроме 00/90) ссылается на Error Workflow.
//
// Использование: node tools/lint_workflows.js workflows
'use strict';
const fs = require('fs');
const path = require('path');

const dir = process.argv[2] || 'workflows';
const CREDS = new Set(['SVF Telegram Bot', 'SVF LLM API Key', 'SVF Shlink API Key', 'SVF Pinterest Token']);
const ON_ERROR = new Set(['stopWorkflow', 'continueRegularOutput', 'continueErrorOutput']);
const BRANCHING = new Set(['n8n-nodes-base.if', 'n8n-nodes-base.switch']);
const SECRET_PATTERNS = [
  [/\b\d{8,10}:AA[A-Za-z0-9_-]{30,}\b/, 'Telegram bot token'],
  [/\bAIza[0-9A-Za-z_-]{35}\b/, 'Google API key'],
  [/\bsk-[A-Za-z0-9]{20,}\b/, 'OpenAI-style key'],
  [/Bearer\s+[A-Za-z0-9._-]{20,}/, 'Bearer token'],
  [/pina_[A-Za-z0-9]{20,}/, 'Pinterest token'],
];

const problems = [];
const report = (f, msg) => problems.push(`${f}: ${msg}`);
const webhookIds = new Map();

function strings(obj, out = []) {
  if (typeof obj === 'string') out.push(obj);
  else if (Array.isArray(obj)) obj.forEach(v => strings(v, out));
  else if (obj && typeof obj === 'object') Object.values(obj).forEach(v => strings(v, out));
  return out;
}

for (const f of fs.readdirSync(dir).filter(x => x.endsWith('.json')).sort()) {
  const raw = fs.readFileSync(path.join(dir, f), 'utf8');
  const wf = JSON.parse(raw);
  const names = new Set(wf.nodes.map(n => n.name));
  const outputsUsed = {};
  for (const [src, c] of Object.entries(wf.connections)) {
    outputsUsed[src] = (c.main || []).map(arr => (arr || []).length > 0);
  }

  for (const n of wf.nodes) {
    // 1. ссылки $('...')
    for (const s of strings(n.parameters)) {
      for (const m of s.matchAll(/\$\(\s*'([^']+)'\s*\)/g)) {
        if (!names.has(m[1])) report(f, `${n.name}: ссылка на несуществующую ноду $('${m[1]}')`);
      }
    }
    // 2–3. onError и error-выходы
    if (n.onError && !ON_ERROR.has(n.onError)) report(f, `${n.name}: недопустимый onError=${n.onError}`);
    const used = outputsUsed[n.name] || [];
    if (n.onError === 'continueErrorOutput' && !used[1]) report(f, `${n.name}: continueErrorOutput без подключённого error-выхода`);
    if (used[1] && n.onError !== 'continueErrorOutput' && !BRANCHING.has(n.type)) {
      report(f, `${n.name}: подключён output 1, но onError != continueErrorOutput`);
    }
    // 4. credentials
    for (const c of Object.values(n.credentials || {})) {
      if (!CREDS.has(c.name)) report(f, `${n.name}: неизвестный credential "${c.name}"`);
    }
    // 5. webhookId
    if (n.webhookId) {
      if (webhookIds.has(n.webhookId)) report(f, `${n.name}: webhookId дублирует ${webhookIds.get(n.webhookId)}`);
      webhookIds.set(n.webhookId, `${f}/${n.name}`);
    }
  }
  // 6. секреты
  for (const [re, label] of SECRET_PATTERNS) if (re.test(raw)) report(f, `похоже на секрет: ${label}`);
  // 7. error workflow
  if (!/^(00|90)_/.test(f) && wf.settings?.errorWorkflow !== 'svfErrorHandler1') report(f, 'не задан errorWorkflow');
  console.log('linted', f, wf.nodes.length, 'nodes');
}

if (problems.length) {
  console.log(problems.join('\n'));
  console.log(`LINT PROBLEMS: ${problems.length}`);
  process.exit(1);
}
console.log('LINT OK');
