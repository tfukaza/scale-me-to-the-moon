// Finds source the game never runs. Run from app/:
//   node scripts/dead-code.mjs            fails when a source file is neither run by a page nor exercised as a mechanism
//   node scripts/dead-code.mjs --report   also lists files that keep under a third of their code
//
// A file is live when a page keeps some of its code after tree-shaking, or when it holds only types and a live
// file imports it. Simulation files may instead be kept by the engine test, so a mechanism that is not on the
// floor yet is still exercised. A file with runtime code that is imported only for its types is dead: move the
// types to a live owner.
import { readdirSync, readFileSync, existsSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import * as esbuild from 'esbuild';
import { compile } from 'svelte/compiler';

const root = resolve('.');
const source = 'src';
/** Folders that hold simulation code only. The engine test may keep their files alive. */
const simulation = ['src/lib/game/'];
const engineTest = 'src/lib/game/__tests__/simulation-engine.test.ts';
/**
 * Mechanisms kept for future levels that no station runs yet and no engine test exercises. Each leaves this list
 * when a station uses it or a test drives it; the list only shrinks. A listed file that is live or gone is an error.
 */
const pending = [
	'src/lib/campaign/ai-workload.ts',
	'src/lib/campaign/migration-profile.ts',
	'src/lib/game/service/cluster.ts',
	'src/lib/game/service/floor-state.ts',
	'src/lib/game/service/monitor.ts',
	'src/lib/game/service/scaling.ts',
	'src/lib/game/service/scorecard.ts',
	'src/lib/game/engine/service.ts',
	'src/lib/game/engine/wakes.ts',
	'src/lib/game/model-run.ts',
	'src/lib/game/resources/copies.ts',
	'src/lib/game/resources/migration.ts',
	'src/lib/game/resources/ownership.ts',
	'src/lib/game/resources/recipe-store.ts',
	'src/lib/game/resources/row-binding.ts',
	'src/lib/game/resources/service-line.ts',
	'src/lib/game/resources/state-rows.ts',
	'src/lib/game/upload-readings.ts',
	'src/lib/game/upload-service.ts'
];

function walk(dir, out = []) {
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) { if (!entry.name.startsWith('.')) walk(path, out); }
		else if (/\.(ts|svelte)$/.test(entry.name) && !entry.name.endsWith('.d.ts')) out.push(path);
	}
	return out;
}

const files = walk(source);
const known = new Set(files);
const isTest = (file) => file.includes('/__tests__/');

function local(from, spec) {
	let base;
	if (spec.startsWith('$lib')) base = join('src/lib', spec.slice(4));
	else if (spec.startsWith('.')) base = join(dirname(from), spec);
	else return undefined;
	for (const path of [base, `${base}.ts`, `${base}.svelte`, `${base}/index.ts`]) if (known.has(path)) return path;
	return undefined;
}

const svelte = {
	name: 'svelte',
	setup(build) {
		build.onResolve({ filter: /^\$lib/ }, (args) => {
			const base = join(root, 'src/lib', args.path.slice(4));
			for (const path of [base, `${base}.ts`, `${base}.svelte`, `${base}/index.ts`])
				if (existsSync(path) && statSync(path).isFile()) return { path };
			return { path: base };
		});
		build.onResolve({ filter: /^(\$app|\$env|esm-env|svelte|vitest)/ }, (args) => ({ path: args.path, external: true }));
		build.onLoad({ filter: /\.svelte$/ }, (args) => ({
			contents: compile(readFileSync(args.path, 'utf8'), { generate: 'client', css: 'injected', filename: args.path, dev: false }).js.code,
			loader: 'js'
		}));
	}
};

/** Bytes of each source file that survive in a bundle of `entries`. */
async function kept(entries) {
	const result = await esbuild.build({
		entryPoints: entries, bundle: true, write: false, outdir: 'out', format: 'esm', metafile: true, treeShaking: true,
		splitting: true, plugins: [svelte], logLevel: 'silent',
		loader: { '.css': 'empty', '.png': 'empty', '.svg': 'empty', '.webp': 'empty', '.jpg': 'empty', '.mp3': 'empty', '.woff2': 'empty' }
	});
	const bytes = new Map();
	for (const output of Object.values(result.metafile.outputs))
		for (const [file, input] of Object.entries(output.inputs)) bytes.set(file, (bytes.get(file) ?? 0) + input.bytesInOutput);
	const sizes = new Map(Object.entries(result.metafile.inputs).map(([file, input]) => [file, input.bytes]));
	return { bytes, sizes };
}

/** Every local import of a file, type imports included. */
function imports(file) {
	const text = readFileSync(file, 'utf8');
	const found = new Set();
	const pattern = /(?:import|export)[^;'"]*?from\s*['"]([^'"]+)['"]|import\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]/g;
	for (let match; (match = pattern.exec(text)); ) {
		const path = local(file, match[1] ?? match[2] ?? match[3]);
		if (path) found.add(path);
	}
	return found;
}

async function typesOnly(file) {
	if (!file.endsWith('.ts')) return false;
	const out = await esbuild.transform(readFileSync(file, 'utf8'), { loader: 'ts', minify: true });
	return out.code.replace(/export\s*\{\s*\};?/g, '').trim() === '';
}

const pages = files.filter((file) => file.startsWith('src/routes/'));
const page = await kept(pages);
const test = existsSync(engineTest) ? await kept([engineTest]) : { bytes: new Map(), sizes: new Map() };

const graph = new Map(files.map((file) => [file, imports(file)]));
const types = new Set();
for (const file of files) if (await typesOnly(file)) types.add(file);

const live = new Set(files.filter((file) => (page.bytes.get(file) ?? 0) > 0 || pages.includes(file)));
const mechanisms = new Set(files.filter((file) => !live.has(file) && !isTest(file)
	&& simulation.some((dir) => file.startsWith(dir)) && (test.bytes.get(file) ?? 0) > 0));
for (let grew = true; grew; ) {
	grew = false;
	for (const file of files) {
		if (!live.has(file) && !mechanisms.has(file)) continue;
		for (const target of graph.get(file)) {
			if (!types.has(target) || live.has(target) || mechanisms.has(target)) continue;
			(live.has(file) ? live : mechanisms).add(target);
			grew = true;
		}
	}
}

/** Data files (sprite atlases, tables) that no running source file imports. */
function orphanData() {
	const data = [];
	(function list(dir) {
		for (const entry of readdirSync(dir, { withFileTypes: true })) {
			const path = join(dir, entry.name);
			if (entry.isDirectory()) { if (!entry.name.startsWith('.') && entry.name !== 'node_modules') list(path); }
			else if (entry.name.endsWith('.json')) data.push(path);
		}
	})(join(source, 'lib'));
	const read = new Set();
	for (const file of files)
		for (const match of readFileSync(file, 'utf8').matchAll(/['"](\.{1,2}\/[^'"]+\.json)['"]/g)) read.add(join(dirname(file), match[1]));
	return data.filter((file) => !read.has(file)).sort();
}

const waiting = new Set(pending);
const stale = pending.filter((file) => !known.has(file) || live.has(file) || mechanisms.has(file));
const dead = files.filter((file) => !isTest(file) && !live.has(file) && !mechanisms.has(file) && !waiting.has(file)).sort();
const report = process.argv.includes('--report');
if (report) {
	const thin = [...live].filter((file) => !types.has(file) && file.endsWith('.ts'))
		.map((file) => ({ file, kept: page.bytes.get(file) ?? 0, size: page.sizes.get(file) ?? 1 }))
		.filter((entry) => entry.kept < entry.size / 3).sort((a, b) => (b.size - b.kept) - (a.size - a.kept));
	console.log(`${files.length} source files: ${live.size} run by a page, ${mechanisms.size} kept by the engine test, ${pending.length} pending, ${dead.length} dead.`);
	if (mechanisms.size) console.log(`\nMechanisms not on the floor yet:\n${[...mechanisms].sort().map((file) => `  ${relative(source, file)}`).join('\n')}`);
	if (thin.length) console.log(`\nKeeping under a third of their code:\n${thin.map((entry) => `  ${relative(source, entry.file)}  ${(entry.kept / 1024).toFixed(1)} of ${(entry.size / 1024).toFixed(1)} KB`).join('\n')}`);
}
if (stale.length) {
	console.error(`\nNo longer pending (now used, exercised or deleted). Take them off the pending list:\n${stale.map((file) => `  ${relative(source, file)}`).join('\n')}`);
	process.exit(1);
}
if (dead.length) {
	console.error(`\n${dead.length} source file${dead.length === 1 ? '' : 's'} never run${dead.length === 1 ? 's' : ''}:\n${dead.map((file) => `  ${relative(source, file)}`).join('\n')}`);
	console.error('\nDelete them, or move the types a live file needs to a live owner.');
	process.exit(1);
}
const orphans = orphanData();
if (orphans.length) {
	console.error(`\n${orphans.length} data file${orphans.length === 1 ? '' : 's'} no source file imports:\n${orphans.map((file) => `  ${relative(source, file)}`).join('\n')}`);
	process.exit(1);
}
if (!report) console.log(`No dead source: ${live.size} files run by a page, ${mechanisms.size} kept by the engine test, ${pending.length} mechanisms pending.`);
