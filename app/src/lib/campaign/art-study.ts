import { install, installSqlite, makeInstallation } from './equipment';
import { JobNetwork, batches, type Batch } from './job-network';
import type { Discipline } from '../game/work-queue';
import { storageProbe } from './storage-probe';
import { PaceClock, webTiming } from '../game/pace';
import { cablePaths, project } from '../factory/isometric';
import { polylineLength } from '../game/polyline';
import { TrafficPlayback } from '../factory/traffic-playback';
import { machineSprite } from '../factory/machine-sprites';
import type { FloorFrame } from '../factory/floor-renderer';
import type { PlayableModel } from './runtime';
import type { Machine } from '../factory/topology';

export interface StudySettings {
	dispatch: boolean;
	embedded: boolean;
	tier: number;
	discipline: Discipline;
	mixed: boolean;
	capacity: number;
	workers: number;
}

const disciplines: Record<Discipline, string> = {
	fifo: 'FIFO',
	strict: 'Strict priority',
	weighted: 'Weighted 2:1',
};

// The campaign's urgent bursts can go straight to free workers. Keep the
// same arrival times, but interleave classes to exercise both banks of gates.
const urgent = new Set([0, 1, 3, 6, 8, 11, 12, 15, 16, 17]);
const mixedArrivals: Batch = {
	...batches['priority-fairness'],
	targets: [],
	brief: 'Routine and urgent parcels arrive together.',
	jobs: batches['priority-fairness'].jobs.map((job, index) => ({
		...job,
		kind: urgent.has(index) ? 'urgent' : 'routine',
	})),
};

export function artStudy(settings: StudySettings) {
	const board = makeInstallation();
	const deck = { x: 0, y: 0, width: 448, height: 320, base: 448 };
	const entry = install(board, 'fiber', 48, 112, 'clients');
	const host = install(board, settings.dispatch ? 'queue' : 'app', 208, 112, 'host');
	board.links.push([entry.id, host.id]);
	let jobs: JobNetwork | undefined;
	let model: PlayableModel;
	if (settings.dispatch) {
		host.settings = {
			capacity: String(settings.capacity),
			preferred: 'urgent',
			discipline: disciplines[settings.discipline],
		};
		for (let i = 0; i < settings.workers; i++) {
			const worker = install(board, 'worker', i === 0 ? 368 : 176, i === 0 ? 80 : 272);
			board.links.push([host.id, worker.id]);
		}
		jobs = new JobNetwork(board, settings.mixed ? mixedArrivals : batches['priority-fairness']);
		model = jobs;
	} else {
		host.level = settings.tier;
		if (settings.embedded) installSqlite(host);
		else board.links.push([host.id, install(board, 'db', 368, 112).id]);
		model = storageProbe(
			{
				board,
				hostStorage: { host: settings.embedded ? { kind: 'module', id: 'sqlite' } : { kind: 'remote' } },
				appModules: { host: [{ id: 'sqlite', kind: 'sqlite', open: settings.embedded }] },
			},
			'signature-1',
		);
	}
	const clock = new PaceClock();
	const floor = model.floor!();
	// Use the standard rim for the modem in the study without changing existing saves.
	const routing = new Map<string, Machine>(
		board.nodes.map((n) => [n.id, n === entry ? { ...n, kind: 'router' } : n]),
	);
	const paths = cablePaths(board.links, routing, deck);
	const frame: FloorFrame = {
		clock,
		deck,
		fibers: [],
		directCanvas: true,
		flow: floor.flow,
		replyFlow: floor.replyFlow,
		traffic: floor.traffic,
		// Allow the jib to swing above the deck and the descending optical
		// pair to clear its west corner without changing any tile positions.
		frame: { left: 0, top: -36, width: 664, height: 490 },
		speed: 1,
		paused: false,
		nodes: board.nodes
			.map((n) => ({
				id: n.id,
				kind: n.kind,
				...project(n),
				modules: n.modules,
				fullPad: true,
				line: jobs?.readLine(n.id),
				sprite: machineSprite(n.kind, n.level, n.art),
			}))
			.sort((a, b) => a.y - b.y),
		routes: Array.from(paths, ([id, pts]) => ({
			id,
			pts,
			length: polylineLength(pts),
			down: false,
			mismatch: '',
			jacket: '#c38651',
		})),
	};
	const busy = new Set<string>();
	const end = jobs ? 20000 : 180;
	return {
		clock,
		frame,
		jobs,
		model,
		board,
		end,
		pace: jobs ? 1 : webTiming.pace,
		advance(ms: number) {
			const reached = Math.min(end, ms);
			model.advanceTo(reached);
			TrafficPlayback.busy(floor.traffic, reached, (jobs ? 1 : webTiming.pace) * 250, busy);
			for (const node of frame.nodes) {
				node.active = busy.has(node.id);
				node.pressure = jobs?.recentRefusal(node.id) ? 'critical'
					: node.line && node.line.depth >= node.line.capacity ? 'overloaded' : undefined;
			}
			return reached;
		},
	};
}
