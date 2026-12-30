#!/usr/bin/env node
/**
 * Zero-dependency single-file HTML bundler for Arrows Puzzle Escape.
 * Bundles games/arrows/index.html + styles.css + all ES modules under games/arrows/src/
 * into /Users/guozhilong/Desktop/work/homepage/箭头逃脱.html.
 */

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..', '..');
const SRC_DIR = path.join(__dirname, 'src');
const INDEX_HTML = path.join(__dirname, 'index.html');
const OUTPUT_HTML = path.join(REPO_ROOT, '箭头逃脱.html');

/**
 * Recursively discover all local ES module imports starting from entryPath.
 */
function collectModules(entryPath, visited = new Map()) {
  const abs = path.resolve(entryPath);
  if (visited.has(abs)) return visited;

  const code = fs.readFileSync(abs, 'utf8');
  const relId = './' + path.relative(SRC_DIR, abs).replace(/\\/g, '/');
  visited.set(abs, { abs, relId, code });

  const importRe = /^\s*(?:import|export)\s+(?:[\s\S]*?\s+from\s+)?['"](\.[^'"]+)['"]\s*;?/gm;
  let match;
  while ((match = importRe.exec(code)) !== null) {
    const spec = match[1];
    const resolved = path.resolve(path.dirname(abs), spec);
    collectModules(resolved, visited);
  }
  return visited;
}

/**
 * Convert an ES module's source into a scoped CommonJS-like factory body.
 * Supports:
 * - import { a, b as c } from './x.js'
 * - import def from './x.js'
 * - import def, { a } from './x.js'
 * - import * as ns from './x.js'
 * - export const/let/var/function/async function/class
 * - export { a, b as c }
 * - export { a, b as c } from './x.js'
 * - export default ...
 */
function transformEsmToCjs(code, moduleDir) {
  const exportsList = [];
  let out = code;

  const resolveSpec = (spec) => {
    const abs = path.resolve(moduleDir, spec);
    return './' + path.relative(SRC_DIR, abs).replace(/\\/g, '/');
  };

  // 1) Re-exports: export { a, b as c } from './x.js';
  out = out.replace(
    /^\s*export\s*\{([^}]+)\}\s*from\s*['"](\.[^'"]+)['"]\s*;?/gm,
    (_, specs, specPath) => {
      const id = resolveSpec(specPath);
      const tmp = `__reexp_${Math.random().toString(36).slice(2, 8)}`;
      const lines = [`const ${tmp} = __require(${JSON.stringify(id)});`];
      for (const item of specs.split(',').map((s) => s.trim()).filter(Boolean)) {
        const parts = item.split(/\s+as\s+/);
        const orig = parts[0].trim();
        const alias = (parts[1] || parts[0]).trim();
        lines.push(`exports[${JSON.stringify(alias)}] = ${tmp}[${JSON.stringify(orig)}];`);
      }
      return lines.join('\n');
    }
  );

  // 2) Re-export all: export * from './x.js';
  out = out.replace(
    /^\s*export\s*\*\s*from\s*['"](\.[^'"]+)['"]\s*;?/gm,
    (_, specPath) => {
      const id = resolveSpec(specPath);
      return `Object.assign(exports, __require(${JSON.stringify(id)}));`;
    }
  );

  // 3) Side-effect import: import './x.js';
  out = out.replace(
    /^\s*import\s+['"](\.[^'"]+)['"]\s*;?/gm,
    (_, specPath) => `__require(${JSON.stringify(resolveSpec(specPath))});`
  );

  // 4) Namespace import: import * as ns from './x.js';
  out = out.replace(
    /^\s*import\s+\*\s+as\s+([A-Za-z_$][\w$]*)\s+from\s+['"](\.[^'"]+)['"]\s*;?/gm,
    (_, ns, specPath) => `const ${ns} = __require(${JSON.stringify(resolveSpec(specPath))});`
  );

  // 5) Default + named import: import def, { a, b as c } from './x.js';
  out = out.replace(
    /^\s*import\s+([A-Za-z_$][\w$]*)\s*,\s*\{([^}]+)\}\s+from\s+['"](\.[^'"]+)['"]\s*;?/gm,
    (_, defName, named, specPath) => {
      const id = resolveSpec(specPath);
      const tmp = `__imp_${Math.random().toString(36).slice(2, 8)}`;
      const destruct = named
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((item) => {
          const parts = item.split(/\s+as\s+/);
          return parts.length === 2 ? `${parts[0].trim()}: ${parts[1].trim()}` : parts[0].trim();
        })
        .join(', ');
      return `const ${tmp} = __require(${JSON.stringify(id)});\nconst ${defName} = ${tmp}.default;\nconst { ${destruct} } = ${tmp};`;
    }
  );

  // 6) Named import: import { a, b as c } from './x.js';
  out = out.replace(
    /^\s*import\s*\{([^}]+)\}\s*from\s*['"](\.[^'"]+)['"]\s*;?/gm,
    (_, named, specPath) => {
      const id = resolveSpec(specPath);
      const destruct = named
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((item) => {
          const parts = item.split(/\s+as\s+/);
          return parts.length === 2 ? `${parts[0].trim()}: ${parts[1].trim()}` : parts[0].trim();
        })
        .join(', ');
      return `const { ${destruct} } = __require(${JSON.stringify(id)});`;
    }
  );

  // 7) Default import: import def from './x.js';
  out = out.replace(
    /^\s*import\s+([A-Za-z_$][\w$]*)\s+from\s+['"](\.[^'"]+)['"]\s*;?/gm,
    (_, defName, specPath) => `const ${defName} = __require(${JSON.stringify(resolveSpec(specPath))}).default;`
  );

  // 8) export default
  out = out.replace(/^\s*export\s+default\s+/gm, 'exports.default = ');

  // 9) export async function / function / class
  out = out.replace(
    /^\s*export\s+(async\s+)?(function\*?|class)\s+([A-Za-z_$][\w$]*)/gm,
    (_, asyncKw, kw, name) => {
      exportsList.push([name, name]);
      return `${asyncKw || ''}${kw} ${name}`;
    }
  );

  // 10) export const / let / var (supports single identifier declaration)
  out = out.replace(
    /^\s*export\s+(const|let|var)\s+([A-Za-z_$][\w$]*)/gm,
    (_, kw, name) => {
      exportsList.push([name, name]);
      return `${kw} ${name}`;
    }
  );

  // 11) export { a, b as c };
  out = out.replace(
    /^\s*export\s*\{([^}]+)\}\s*;?/gm,
    (_, specs) => {
      for (const item of specs.split(',').map((s) => s.trim()).filter(Boolean)) {
        const parts = item.split(/\s+as\s+/);
        const orig = parts[0].trim();
        const alias = (parts[1] || parts[0]).trim();
        exportsList.push([alias, orig]);
      }
      return '';
    }
  );

  // Append explicit exports at bottom of module scope
  if (exportsList.length > 0) {
    const seen = new Set();
    const lines = [];
    for (const [alias, orig] of exportsList) {
      if (seen.has(alias)) continue;
      seen.add(alias);
      lines.push(`exports[${JSON.stringify(alias)}] = ${orig};`);
    }
    out += '\n' + lines.join('\n') + '\n';
  }

  return out;
}

function build() {
  const html = fs.readFileSync(INDEX_HTML, 'utf8');
  const css = fs.readFileSync(path.join(SRC_DIR, 'styles.css'), 'utf8');
  const entryPath = path.join(SRC_DIR, 'app.js');

  const modules = collectModules(entryPath);
  const registryEntries = [];

  for (const { abs, relId, code } of modules.values()) {
    const transformed = transformEsmToCjs(code, path.dirname(abs));
    registryEntries.push(
      `  ${JSON.stringify(relId)}: function(exports, __require) {\n${transformed}\n  }`
    );
  }

  const bundleJs = `(function() {
  'use strict';
  const __modules = {
${registryEntries.join(',\n')}
  };
  const __cache = Object.create(null);
  function __require(id) {
    if (__cache[id]) return __cache[id].exports;
    const factory = __modules[id];
    if (!factory) {
      throw new Error('Bundled module not found: ' + id);
    }
    const mod = { exports: {} };
    __cache[id] = mod;
    factory(mod.exports, __require);
    return mod.exports;
  }
  __require('./app.js');
})();`;

  // Syntax-check bundled JS before emitting HTML
  new vm.Script(bundleJs, { filename: 'arrows-bundle.js' });

  // Prevent accidental </script> or </style> closing tags inside inlined assets
  const safeCss = css.replace(/<\/style>/gi, '<\\/style>');
  const safeJs = bundleJs.replace(/<\/script>/gi, '<\\/script>');

  let output = html.replace(
    /<link\s+rel=["']stylesheet["']\s+href=["']\.\/src\/styles\.css["']\s*\/?>/i,
    () => `<style>\n${safeCss}\n  </style>`
  );

  output = output.replace(
    /<script\s+type=["']module["']\s+src=["']\.\/src\/app\.js["']\s*><\/script>/i,
    () => `<script>\n${safeJs}\n  </script>`
  );

  if (output.includes('./src/styles.css') || output.includes('./src/app.js')) {
    throw new Error('Failed to inline styles.css or app.js into index.html');
  }

  fs.writeFileSync(OUTPUT_HTML, output, 'utf8');
  const kb = (Buffer.byteLength(output, 'utf8') / 1024).toFixed(1);
  console.log(`Built ${OUTPUT_HTML} (${kb} KB, ${modules.size} modules)`);
}

build();
