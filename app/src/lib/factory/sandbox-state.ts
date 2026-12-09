import { starterPipeline, type Pipeline } from './clickstream';
import { newJourneyState } from './journeys';
import type { LinkStats } from './report-channel';
import { newProduct, newCohorts } from './app-growth';
import { scheduleFault, type WorldIncident } from './world-events';
import { emptyNetwork } from './sandbox-network';
import { identifyInstallations, starter } from './topology';
import { installReporting } from './reporting';
import type { Job, Policy } from './video';
export const waveSeconds = 60;
export const totals = () => ({
	web: 0,
	served: 0,
	authors: 0,
	fresh: 0,
	uploads: 0,
	refused: 0,
	previews: 0,
	hd: 0,
	clicks: 0,
	accepted: 0,
	counted: 0,
	timelyClicks: 0,
	timelyPreviews: 0,
	shopReads: 0,
	shopServed: 0,
});
export type Totals = ReturnType<typeof totals>;
interface Report {
	lateDelivered: number;
	lastLateWave: number;
	wave: number;
	name: string;
	served: number;
	reads: number;
	previews: number;
	hd: number;
	accepted: number;
	counted: number;
	backlog: number;
}
export function freshState(seed: number) {
	const board = starter();
	board.nodes.find((n) => n.kind === 'client')!.x = 65;
	board.nodes.find((n) => n.kind === 'balance')!.x = 413;
	board.nodes.push({
		id: 'router1',
		kind: 'router',
		label: 'Edge router 01',
		x: 235,
		y: 185,
		level: 1,
	});
	board.links.splice(0, 1, ['clients', 'router1'], ['router1', 'lb1']);
	const faultClock = { rng: (seed ^ 0x9e3779b9) >>> 0, nextAt: 0 };
	scheduleFault(faultClock, 0, 250, board);
	for (const app of board.nodes.filter((n) => n.kind === 'app')) app.level = 2;
	identifyInstallations(board);
	installReporting(board, false);
	return {
		version: 4 as const,
		journeys: newJourneyState(),
		channels: {} as Record<string, LinkStats>,
		waveFirstUpload: 1,
		product: newProduct(),
		faultClock,
		seed,
		rng: seed >>> 0,
		time: 0,
		board,
		network: emptyNetwork(),
		jobs: [] as Job[],
		nextUpload: 1,
		videoSlots: 1,
		policy: 'Previews first' as Policy,
		pipeline: { ...starterPipeline(), workers: 1, mode: 'buffered' } as Pipeline,
		clickQueue: [] as number[],
		demand: 1,
		incidents: true,
		total: totals(),
		since: totals(),
		incident: null as WorldIncident | null,
		recent: [] as Report[],
		log: [] as { time: number; text: string }[],
		trend: [] as number[],
		featuredStart: 0,
		openingPreviews: 0,
		openingHd: 0,
		openingChecked: false,
		lastWeb: 0,
		lastServed: 0,
	};
}
export type Save = ReturnType<typeof freshState>;
export function readSave(json: string | null) {
	if (!json) return null;
	try {
		const raw = JSON.parse(json);
		if (raw?.version === 1) {
			const clock = { rng: (raw.seed ^ raw.time ^ 0x9e3779b9) >>> 0, nextAt: 0 };
			scheduleFault(clock, raw.time, 250, raw.board);
			Object.assign(raw, {
				version: 2,
				product: newProduct(true),
				faultClock: clock,
				incident:
					raw.incident && raw.incident.end > raw.time % waveSeconds
						? {
								...raw.incident,
								start: raw.time - (raw.time % waveSeconds) + raw.incident.start,
								end: raw.time - (raw.time % waveSeconds) + raw.incident.end,
							}
						: null,
			});
		}
		if (raw?.version === 2) {
			identifyInstallations(raw.board);
			if (raw.incident?.link) {
				const [a, b] = raw.incident.link;
				raw.incident.wireId = raw.board.links.find(
					([x, y]: [string, string]) => x === a && y === b,
				)?.[2];
			}
			installReporting(raw.board, raw.pipeline.mirror);
			raw.waveFirstUpload = raw.nextUpload - raw.since.uploads;
			raw.total = { ...totals(), ...raw.total };
			raw.since = { ...totals(), ...raw.since };
			const firstClick = raw.total.clicks - raw.since.clicks + 1;
			raw.since.timelyClicks = Math.max(
				0,
				raw.since.accepted - raw.clickQueue.filter((id: number) => id >= firstClick).length,
			);
			raw.since.timelyPreviews = Math.max(
				0,
				raw.since.uploads -
					raw.since.refused -
					raw.jobs.filter((job: Job) => job.type === 'Preview' && job.upload >= raw.waveFirstUpload)
						.length,
			);
			raw.total.timelyClicks = raw.since.timelyClicks;
			raw.total.timelyPreviews = raw.since.timelyPreviews;
			raw.version = 3;
		}
		if (raw?.version === 3) {
			raw.network.pools = {};
			raw.network.wires = {};
			raw.channels = {};
			raw.journeys = newJourneyState();
			raw.product.cohorts = newCohorts();
			// Older saves recorded acknowledgements but not the ID range of each past wave.
			const first = raw.total.clicks - raw.since.clicks + 1;
			for (const id of raw.clickQueue)
				if (id >= first) raw.journeys.origins[id] = Math.floor(raw.time / waveSeconds) + 1;
			for (const r of raw.recent) Object.assign(r, { lateDelivered: 0, lastLateWave: 0 });
			raw.version = 4;
		}
		const s: Save = raw;
		if (
			s.version !== 4 ||
			!s.product?.live ||
			!s.faultClock ||
			!Number.isSafeInteger(s.time) ||
			s.time < 0 ||
			!Array.isArray(s.board.nodes) ||
			!Array.isArray(s.jobs) ||
			!Array.isArray(s.clickQueue) ||
			!s.network.caches ||
			!s.total ||
			!s.since ||
			!s.pipeline
		)
			return null;
		return s;
	} catch {
		return null;
	}
}
