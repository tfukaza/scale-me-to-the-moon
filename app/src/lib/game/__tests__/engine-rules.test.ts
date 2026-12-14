import { describe, expect, it } from 'vitest';
import { allChapterGoals, installedProfiles } from '../../campaign/installed-profiles';

/** Every source file of the app, without its tests. */
const sources = Object.entries(import.meta.glob(['/src/**/*.ts', '/src/**/*.svelte', '!/src/**/__tests__/**'], {
	eager: true,
	import: 'default',
	query: '?raw',
}) as Record<string, string>);
const filesWith = (pattern: RegExp) => sources.filter(([, source]) => pattern.test(source)).map(([path]) => path).sort();

describe('one engine for the whole game', () => {
	it('reads the source tree', () => {
		expect(sources.length).toBeGreaterThan(300);
		expect(filesWith(/export class Engine</)).toEqual(['/src/lib/game/engine/engine.ts']);
	});

	it('lets no interval timer drive a simulation', () => {
		// Every floor plays on the shell's pace loop. A page timer would step a model at a speed of its own.
		expect(filesWith(/\bsetInterval\s*\(/)).toEqual([]);
	});

	it('advances models from one loop', () => {
		expect(filesWith(/\bstartPaceLoop\s*\(/)).toEqual(['/src/lib/ui/GameShell.svelte', '/src/lib/ui/pace-loop.ts']);
		// Animation frames belong to that loop and to code that only draws.
		expect(filesWith(/\brequestAnimationFrame\s*\(/)).toEqual([
			'/src/lib/factory/Map.svelte',
			'/src/lib/factory/ResultConfetti.svelte',
			'/src/lib/factory/TutorialPrompt.svelte',
			'/src/lib/factory/floor-renderer.ts',
			'/src/lib/factory/gpu-floor.ts',
			'/src/lib/ui/pace-loop.ts',
			'/src/routes/preview/factory-art/catalog/+page.svelte',
		]);
	});

	it('builds an event world only inside the engine', () => {
		expect(filesWith(/\bcreateWorld\s*[<(]|new SimulationWorld\b/)).toEqual([
			'/src/lib/game/engine/engine.ts',
			'/src/lib/game/world.ts',
		]);
	});

	it('gives a run no engine of its own', () => {
		// A model owns its engine. The run that plays it only says how far, so there is one clock per run.
		const run = sources.find(([path]) => path === '/src/lib/game/model-run.ts');
		expect(run?.[1]).toMatch(/export class ModelRun\b/);
		expect(run?.[1]).not.toMatch(/engine\/engine|new Engine\b/);
		expect(filesWith(/\bSimulationRun\b|\bSimulationComponent\b/)).toEqual([]);
	});

	it('has one connection pool', () => {
		// The web engine, the Sandbox, the scaling drill and the city all borrow connections from the same class.
		expect(filesWith(/export class ConnectionPool\b/)).toEqual(['/src/lib/factory/connection-pool.ts']);
		expect(filesWith(/\breserveConnection\b|\bDatabasePool\b|database-pool/)).toEqual([]);
	});

	it('admits every web request through a machine\'s station', () => {
		// No floor grants its machines a second's worth of work at a time: a request waits its turn on a processor.
		expect(filesWith(/\bWorkerBudget\b/)).toEqual([]);
		// Processors are reserved by the shared stations, and by the redundancy trial's own probe-aware admission.
		expect(filesWith(/\breserveService\s*\(/)).toEqual([
			'/src/lib/factory/machine-service.ts',
			'/src/lib/game/stations/database.ts',
			'/src/lib/game/stations/processor.ts',
			'/src/lib/redundancy/trial.ts',
		]);
	});

	it('keeps the simulation core free of the renderer and the UI', () => {
		const core = sources.filter(([path]) => path.startsWith('/src/lib/game/'));
		expect(core.length).toBeGreaterThan(20);
		const rendering = /from\s+['"](?:pixi\.js|svelte(?:\/[\w-]+)*|[^'"]+\.svelte)['"]|\b(?:document|navigator|localStorage)\./;
		expect(core.filter(([, source]) => rendering.test(source)).map(([path]) => path)).toEqual([]);
	});

	it('resolves every chapter goal, live or hidden, to a profile', () => {
		const goals = allChapterGoals.flatMap(chapter => chapter.workloads);
		expect(goals.length).toBeGreaterThan(30);
		expect(goals.filter(id => !installedProfiles.has(id))).toEqual([]);
	});
});
