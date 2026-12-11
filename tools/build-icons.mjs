// Genera js/icons.js con solo los íconos de Lucide que usa Noctty (SVG embebidos → funcionan offline).
// Uso: npm pack lucide-static && tar xzf lucide-static-*.tgz && node tools/build-icons.mjs package/icons
import { readFileSync, writeFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';

const iconsDir = process.argv[2];
if (!iconsDir || !existsSync(iconsDir)) {
    console.error('Indica la carpeta de íconos de lucide-static: node tools/build-icons.mjs <ruta>/icons');
    process.exit(1);
}
const files = [];
const walk = dir => readdirSync(dir).forEach(f => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(js|html)$/.test(f) && !p.endsWith('icons.js')) files.push(p);
});
walk('js');
files.push('index.html');
const names = new Set(['circle']);
for (const f of files) {
    const src = readFileSync(f, 'utf8');
    for (const m of src.matchAll(/['"`]([a-z][a-z0-9-]*)['"`]/g)) names.add(m[1]);
    for (const m of src.matchAll(/data-icon="([a-z0-9-]+)"/g)) names.add(m[1]);
}
const out = {};
for (const name of [...names].sort()) {
    const file = join(iconsDir, `${name}.svg`);
    if (!existsSync(file)) continue;
    const svg = readFileSync(file, 'utf8');
    const inner = svg.replace(/<!--[\s\S]*?-->/g, '').replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '').replace(/\s*\n\s*/g, '').trim();
    out[name] = inner;
}
const body = Object.entries(out).map(([k, v]) => `    ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n');
writeFileSync('js/icons.js', `// Generado por tools/build-icons.mjs a partir de lucide-static (licencia ISC). No editar a mano.\nexport const ICONS = {\n${body}\n};\n`);
console.log(`${Object.keys(out).length} íconos escritos en js/icons.js`);
