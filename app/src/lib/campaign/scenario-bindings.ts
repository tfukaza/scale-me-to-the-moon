import { deliveryBoard } from './edge-delivery';
import type { Board } from '../factory/topology';
import type { Installation, Installed } from './equipment';
import type { Experiment } from './experiment';
import { models } from './models';
import type { Settings, SimulationComponent } from './runtime';
import { missingPath } from './simulation-profile';
import { InstalledGraph, policyKey, recipeById } from './workshop-design';

interface BoardInputs {
	readonly board: Installation;
	readonly webBoard: Board;
	readonly paths: InstalledGraph;
	readonly settings: Settings;
	readonly recipe: Experiment;
}
type BoardBinding = (inputs: BoardInputs) => SimulationComponent<string>;

function policy(workload: string, key: string, node: Installed | undefined, fallback?: string) {
	const source = recipeById.get(workload);
	const dial = source?.dials.find(candidate => candidate.key === key);
	if (!source || !dial) throw new Error('Unknown simulation control ' + workload + '/' + key);
	return node?.settings[policyKey(source, dial)] ?? fallback ?? dial.choices[0];
}

function blog(options: { rename?: boolean } = {}): BoardBinding {
	return ({ paths, settings }) => {
		const app = paths.receiver('app');
		const mongo = app?.settings.schemaStore === 'MongoDB';
		const storage = app && paths.downstream(app, mongo ? 'mongo' : 'db');
		if (!storage) return missingPath('Connect Node.js to the publishing store selected in its inspector.');
		return models.blogSchema({ ...settings,
			layout: mongo ? policy('blog-schema-design', 'layout', storage, 'MongoDB references') : 'PostgreSQL tables',
			index: policy('blog-schema-design', 'index', storage),
			...(options.rename ? { copies: policy('blog-author-rename', 'copies', storage) } : {}),
		});
	};
}

const packetControls = {
	bandwidth: { workload: 'network-bandwidth', fallback: '128', tool: 'fiber' },
	buffer: { workload: 'send-buffer', fallback: '16', tool: 'fiber' },
	depth: { workload: 'server-queue', fallback: '16', tool: 'app' },
	threads: { workload: 'cpu-contention', fallback: '16', tool: 'app' },
} as const;

function burst(...controls: (keyof typeof packetControls)[]): BoardBinding {
	return ({ paths, settings, webBoard }) => {
		const fiber = paths.receiver('fiber');
		const app = fiber && paths.downstream(fiber, 'app');
		if (!app) return missingPath('Connect the Public fiber output to Node.js so packets reach the request path.');
		const configuration: Settings = { ...settings };
		for (const [key, control] of Object.entries(packetControls)) configuration[key] ??= control.fallback;
		for (const key of controls) {
			const control = packetControls[key];
			configuration[key] = policy(control.workload, key, control.tool === 'fiber' ? fiber : app);
		}
		return models.burst({ ...configuration, fiberId: fiber.id, appId: app.id }, webBoard);
	};
}

function sharedCompute({ paths, recipe, settings }: BoardInputs) {
		const app = paths.receiver('app');
		const encode = app && paths.downstream(app, 'encode');
		if (!encode) return missingPath('Connect a serving Node.js application to the FFmpeg render station.');
		return models.sharedCompute({ ...settings, pool: policy('shared-workers', 'pool', app),
			slots: policy('shared-workers', 'slots', encode), allocation: policy('shared-workers', 'allocation', encode) });
}

const edgeDelivery: BoardBinding = ({ board, paths, settings, recipe }) => {
	const cdn = paths.receiver('cdn');
	const assets = policy(recipe.id, 'assets', cdn ?? board.nodes.find(node => node.tool === 'cdn'));
	const fiber = paths.receiver('fiber');
	// A pass-through Cloudflare forwards every request, so either path reaches the origin uncached.
	const throughCdn = cdn && paths.downstream(cdn, 'app');
	const route = assets === 'Origin' ? throughCdn ?? (fiber && paths.downstream(fiber, 'app')) : throughCdn;
	if (!route) return missingPath(assets === 'Origin' ? 'Connect Public fiber to Node.js, directly or through Cloudflare.' : 'Connect Public fiber to Cloudflare, then connect Cloudflare to Node.js.');
	return models.staticAssets({ ...settings, assets }, deliveryBoard(board));
};
const uploadDelivery: BoardBinding = ({ paths, settings, recipe }) => {
	const app = paths.receiver('app');
	if (!app) return missingPath('Connect public fiber to Node.js to receive uploads.');
	const mode = policy(recipe.id, 'mode', app);
	const handoff = mode === 'Inline' ? app : paths.downstream(app, 'queue');
	if (!handoff) return missingPath('Connect Node.js to RabbitMQ so a receipt can name a durable job.');
	const workers = paths.outputsOf(handoff).filter(node => node.tool === 'worker');
	if (!workers.length) return missingPath('Connect ' + handoff.label + ' to Celery so accepted files can finish processing.');
	return models.uploadIntake({ ...settings, mode,
		transport: policy('async-receipt', 'transport', app),
		cleanup: policy('async-receipt', 'cleanup', app),
		connectedWorkers: String(workers.reduce((slots, worker) => slots + worker.level, 0)) });
};

export const boardBindings: Readonly<Partial<Record<string, BoardBinding>>> = {
	'three-tier-blog': blog(),
	'blog-schema-design': blog(),
	'blog-author-rename': blog({ rename: true }),
	'buffer-admission': uploadDelivery,
	'async-receipt': uploadDelivery,
	'edge-ticket': edgeDelivery,
	'edge-cdn': edgeDelivery,
	'shared-workers-opening': sharedCompute,
	'shared-workers': sharedCompute,
	'network-bandwidth': burst('bandwidth', 'threads'),
	'send-buffer': burst('buffer'),
	'server-queue': burst('bandwidth', 'buffer', 'depth', 'threads'),
	'cpu-contention': burst('threads'),
	'packet-budget': burst('bandwidth', 'buffer', 'depth', 'threads'),
};

export function bindBoard(binding: BoardBinding, recipe: Experiment, board: Installation, webBoard: Board, variants: Settings) {
	return binding({ board, webBoard, paths: new InstalledGraph(board), recipe,
		settings: { ...recipe.configuration, ...variants } });
}
