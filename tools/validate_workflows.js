// Validates generated workflows against real n8n node descriptions:
//  - node type + typeVersion exist
//  - every parameter we set survives NodeHelpers.getNodeParameters (i.e. is known & visible)
//  - connections reference existing nodes; no orphan non-sticky nodes
const fs = require('fs'), path = require('path');
const { NodeHelpers } = require('n8n-workflow');
const base = path.resolve('node_modules/n8n-nodes-base');
const pkg = require(path.join(base, 'package.json'));
const index = {};
for (const f of pkg.n8n.nodes) {
  const name = path.basename(f).replace('.node.js', '');
  index[name.toLowerCase()] = path.join(base, f);
}
const cache = {};
function desc(type, version) {
  const short = type.split('.')[1].toLowerCase();
  const file = index[short] || Object.entries(index).find(([k]) => k === short)?.[1];
  if (!file) throw new Error('unknown node type ' + type);
  if (!cache[file]) { const m = require(file); cache[file] = new (Object.values(m)[0])(); }
  const inst = cache[file];
  if (inst.nodeVersions) {
    const v = inst.nodeVersions[version];
    if (!v) throw new Error(`${type}: no version ${version} (have ${Object.keys(inst.nodeVersions)})`);
    return v.description;
  }
  const vs = [].concat(inst.description.version);
  if (!vs.includes(version)) throw new Error(`${type}: no version ${version} (have ${vs})`);
  return inst.description;
}
function diff(set, got, p = '') {
  const out = [];
  if (set && typeof set === 'object' && !Array.isArray(set)) {
    for (const k of Object.keys(set)) {
      if (k === '__rl' || k === 'mode' && p.endsWith('Id')) continue;
      if (!got || !(k in got)) { out.push(p + k); continue; }
      if (['value','schema','assignments','conditions','options','rules','values','parameters','column','interval'].includes(k) && typeof set[k] === 'object') continue; // free-form-ish
      out.push(...diff(set[k], got[k], p + k + '.'));
    }
  }
  return out;
}
let problems = 0;
for (const f of fs.readdirSync(process.argv[2]).filter(f => f.endsWith('.json')).sort()) {
  const wf = JSON.parse(fs.readFileSync(path.join(process.argv[2], f)));
  const names = new Set(wf.nodes.map(n => n.name));
  const connected = new Set();
  for (const [src, c] of Object.entries(wf.connections)) {
    if (!names.has(src)) { console.log(f, 'conn from unknown', src); problems++; }
    connected.add(src);
    for (const outs of c.main) for (const e of outs) { if (!names.has(e.node)) { console.log(f, 'conn to unknown', e.node); problems++; } connected.add(e.node); }
  }
  for (const n of wf.nodes) {
    if (n.type.endsWith('stickyNote')) continue;
    if (!connected.has(n.name) && wf.nodes.length > 1) { console.log(f, 'orphan node', n.name); problems++; }
    try {
      const d = desc(n.type, n.typeVersion);
      const resolved = NodeHelpers.getNodeParameters(d.properties, n.parameters, true, false, n, d);
      const lost = diff(n.parameters, resolved);
      if (lost.length) { console.log(`${f} :: ${n.name} (${n.type}@${n.typeVersion}) dropped params: ${lost.join(', ')}`); problems++; }
      for (const [ct] of Object.entries(n.credentials || {})) {
        const ok = (d.credentials || []).some(c => c.name === ct) || ct === 'httpHeaderAuth';
        if (!ok) { console.log(f, n.name, 'credential type not accepted', ct); problems++; }
      }
    } catch (e) { console.log(f, n.name, 'ERROR', e.message); problems++; }
  }
  console.log('checked', f, wf.nodes.length, 'nodes');
}
console.log(problems ? `PROBLEMS: ${problems}` : 'ALL OK');
process.exit(problems ? 1 : 0);
