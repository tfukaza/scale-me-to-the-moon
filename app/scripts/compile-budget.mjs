// Fails when one Svelte component takes too long to compile.
// The dev server recompiles a component on every save, so a single slow file stalls every edit.
// CLAUDE.md, "Common pitfalls", describes the pattern that once made one file take 53 s.
// Run from app/: node scripts/compile-budget.mjs   (COMPILE_BUDGET_MS overrides the 5 s limit)
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { compile } from 'svelte/compiler';

const budget = Number(process.env.COMPILE_BUDGET_MS ?? 5000);

function* components(dir) {
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const path = join(dir, entry.name);
		if (entry.isDirectory()) yield* components(path);
		else if (entry.name.endsWith('.svelte')) yield path;
	}
}

const seconds = (ms) => (ms / 1000).toFixed(1) + ' s';
const started = performance.now();
const times = [];
let failed = false;
for (const filename of components(resolve('src'))) {
	const source = readFileSync(filename, 'utf8');
	const file = relative(process.cwd(), filename);
	let ms = 0;
	try {
		// The dev server builds both outputs: one for the browser and one for server rendering.
		for (const generate of ['client', 'server']) {
			const start = performance.now();
			compile(source, { filename, generate, dev: true, runes: true });
			ms = Math.max(ms, performance.now() - start);
		}
	} catch (error) {
		failed = true;
		console.error(`${file} does not compile: ${error.message}`);
		continue;
	}
	times.push({ file, ms });
	if (ms > budget) {
		failed = true;
		console.error(`${file} took ${seconds(ms)} to compile. The limit is ${seconds(budget)}.`);
	}
}

times.sort((a, b) => b.ms - a.ms);
const slowest = times.slice(0, 3).map((t) => `${t.file.split('/').pop()} ${Math.round(t.ms)} ms`).join(', ');
console.log(`Compiled ${times.length} components in ${seconds(performance.now() - started)}. Slowest: ${slowest}.`);
if (times.some((t) => t.ms > budget)) {
	console.error('Move large {#snippet} blocks into child components. See "Common pitfalls" in CLAUDE.md.');
}
process.exit(failed ? 1 : 0);
