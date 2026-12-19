// Prints how much JavaScript and CSS each page loads before it can start, from the last production build.
// Run from app/ after `npm run build`:
//   node scripts/route-weight.mjs            every route, heaviest first
//   node scripts/route-weight.mjs /campaign  the chunks one route loads, largest first
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';

const client = resolve('.svelte-kit/output/client');
const manifestFile = resolve(client, '.vite/manifest.json');
if (!existsSync(manifestFile)) {
	console.error('No build found. Run `npm run build` first.');
	process.exit(1);
}
const chunks = JSON.parse(readFileSync(manifestFile, 'utf8'));
const { manifest } = await import(pathToFileURL(resolve('.svelte-kit/output/server/manifest-full.js')).href);

const sizes = new Map();
function size(file) {
	if (!sizes.has(file)) {
		const bytes = readFileSync(resolve(client, file));
		sizes.set(file, { raw: bytes.length, gzip: gzipSync(bytes).length });
	}
	return sizes.get(file);
}
const entry = (name) => Object.keys(chunks).find((key) => chunks[key].isEntry && chunks[key].name === name);

/** Every chunk a route imports statically: the app shell, its layouts and the page itself. */
function load(route) {
	const seen = new Set();
	const visit = (key) => {
		if (!key || seen.has(key)) return;
		seen.add(key);
		for (const next of chunks[key].imports ?? []) visit(next);
	};
	visit(entry('entry/start'));
	visit(entry('entry/app'));
	for (const node of [...route.page.layouts, route.page.leaf]) if (node !== undefined) visit(entry('nodes/' + node));
	const css = new Set();
	for (const key of seen) for (const file of chunks[key].css ?? []) css.add(file);
	return { js: [...seen], css: [...css] };
}
const total = (files) => files.reduce((sum, file) => ({ raw: sum.raw + size(file).raw, gzip: sum.gzip + size(file).gzip }), { raw: 0, gzip: 0 });
const kb = (bytes) => (bytes / 1024).toFixed(0).padStart(6) + ' KB';

const pages = manifest._.routes.filter((route) => route.page);
const wanted = process.argv[2];
if (wanted) {
	const route = pages.find((r) => r.id === wanted);
	if (!route) {
		console.error(`No page route "${wanted}". Routes: ${pages.map((r) => r.id).join(' ')}`);
		process.exit(1);
	}
	const { js, css } = load(route);
	console.log(`${wanted}: ${js.length} JavaScript chunks, ${css.length} style sheets\n`);
	console.log('      raw     gzip  file');
	for (const key of js.sort((a, b) => size(chunks[b].file).raw - size(chunks[a].file).raw)) {
		const chunk = chunks[key];
		console.log(`${kb(size(chunk.file).raw)}${kb(size(chunk.file).gzip)}  ${chunk.file.split('/').pop()}${chunk.src ? '  ' + chunk.src : chunk.name ? '  (' + chunk.name + ')' : ''}`);
	}
	for (const file of css.sort((a, b) => size(b).raw - size(a).raw)) console.log(`${kb(size(file).raw)}${kb(size(file).gzip)}  ${file.split('/').pop()}`);
} else {
	const rows = pages.map((route) => {
		const { js, css } = load(route);
		return { id: route.id, js: total(js.map((key) => chunks[key].file)), css: total(css), count: js.length };
	});
	rows.sort((a, b) => b.js.raw - a.js.raw);
	console.log('  JS raw  JS gzip  CSS raw  chunks  route');
	for (const row of rows) console.log(`${kb(row.js.raw)}${kb(row.js.gzip)}${kb(row.css.raw)}${String(row.count).padStart(8)}  ${row.id}`);
}
