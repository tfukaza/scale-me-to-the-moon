import type { FaultWindow } from '../redundancy/fault';
import { newService, restoreService } from './service';
import { starterPipeline, type Pipeline } from './clickstream';
import { newJourneyState } from './journeys';
import type { LinkStats } from './report-channel';
import type { ClickProgress } from './sandbox-clicks';
import { cohortKeys, newProduct, newCohorts, newQualification, qualificationWaves, type Qualification } from './app-growth';
import { scheduleFault, type WorldIncident } from './world-events';
import { emptyNetwork, type NetworkEvent } from './sandbox-network';
import type { EngineSave } from '../game/engine/engine';
import { identifyInstallations, restoreBoardLayout, starter } from './topology';
import { installReporting } from './reporting';
import type { Job, Policy } from './video';
import type { MonitorState } from './monitor';
import type { TimingHistogram } from './scorecard';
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
export interface ObservedUptime { demandSeconds: number; replySeconds: number }
const newUptime = (): ObservedUptime => ({ demandSeconds: 0, replySeconds: 0 });
export function newWaveMeter(complete = true) {
	const uptime = complete ? { feed: newUptime(), shop: newUptime(), links: newUptime(), video: newUptime() } : undefined;
	return { peakLease: 0, rentSeconds: 0, timing: {} as TimingHistogram, uptime };
}
export interface SandboxWaveRecord extends ReturnType<typeof newWaveMeter> {
	modelVersion?: number;
	wave: number;
	workload: string;
	seed: number;
	demand: number;
	incidents: boolean;
	design: string;
	outcomes: Totals;
	standard: boolean;
	qualified: boolean;
}
interface Report {
	lateDelivered: number;
	lateReads?: number;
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
/** What the Sandbox schedules on its engine: the steps of its web requests, and campaign visitors arriving. */
export type SandboxEvent = NetworkEvent | { kind: 'click' };
/** What a second's opening hands to its close. Plain data, so a save can hold a second under way. */
export interface SecondPlan {
	second: Totals;
	uploadReplies: number;
	feature: number;
}
export const sandboxModelVersion = 4;
export function freshState(seed: number) {
	const board = starter();
	board.nodes.find((n) => n.kind === 'balance')!.x = 413;
	board.nodes.push({
		id: 'router1',
		kind: 'router',
		label: 'Edge router 01',
		x: 235,
		y: 185,
		level: 1,
	});
	board.links.unshift(['router1', 'lb1']);
	const faultClock = { rng: (seed ^ 0x9e3779b9) >>> 0, nextAt: 0 };
	scheduleFault(faultClock, 0, 250, board);
	for (const app of board.nodes.filter((n) => n.kind === 'app')) app.level = 2;
	restoreBoardLayout(board);
	identifyInstallations(board);
	installReporting(board, false);
	return {
		version: 7 as const,
		modelVersion: sandboxModelVersion,
		/** The engine's clock and everything still in flight, written by `Sandbox.save()`. */
		clock: undefined as EngineSave<SandboxEvent, SecondPlan> | undefined,
		/** Where the click pipeline stands, in a save taken inside a second. */
		clicking: undefined as (ClickProgress & { arrived: number; acknowledged: number }) | undefined,
		service: newService('online'),
		growthFromWave: null as number | null,
		journeys: newJourneyState(),
		channels: {} as Record<string, LinkStats>,
		waveFirstUpload: 1,
		product: newProduct(),
		qualification: newQualification(),
		previousQualification: false,
		faultClock,
		seed,
		rng: seed >>> 0,
		time: 0,
		board,
		network: emptyNetwork(),
		monitor: undefined as MonitorState | undefined,
		lastStale: 0,
		lastReadFailures: 0,
		jobs: [] as Job<string>[],
		nextUpload: 1,
		videoSlots: 1,
		policy: 'Previews first' as Policy,
		pipeline: { ...starterPipeline(), workers: 1, mode: 'buffered' } as Pipeline,
		clickQueue: [] as number[],
		outstandingClicks: [] as number[],
		demand: 1,
		incidents: true,
		hardwareFaults: false,
		total: totals(),
		since: totals(),
		waveMeter: newWaveMeter(),
		lastWave: null as SandboxWaveRecord | null,
		incident: null as WorldIncident | null,
		drillWindow: null as FaultWindow | null,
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
		const s: Save = raw;
		// Saves from before each machine kept a processor and a queue of its own are not carried over.
		if (
			s?.version !== 7 ||
			!s.clock || Math.floor(s.clock.now / 1000) !== s.time ||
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
		const saved: Qualification | undefined = s.qualification;
		if (!saved || !Array.isArray(saved.waves) || !saved.waves.every(wave => wave && cohortKeys.every(key =>
			Number.isSafeInteger(wave[key]?.met) && wave[key].met >= 0 &&
			Number.isSafeInteger(wave[key]?.offered) && wave[key].offered >= 0))) {
			s.qualification = { ...newQualification(), waveEligible: s.time % waveSeconds === 0 };
		} else {
			s.qualification = { achieved: saved.achieved === true, waveEligible: saved.waveEligible === true,
				waves: saved.waves.slice(-qualificationWaves) };
		}
		if (s.modelVersion < sandboxModelVersion) {
			s.previousQualification = s.qualification.achieved || (s.previousQualification ?? false);
			s.qualification = { ...newQualification(), waveEligible: s.time % waveSeconds === 0 };
			s.modelVersion = sandboxModelVersion;
		}
		s.service = restoreService(s.service, s.time > 0);
		restoreBoardLayout(s.board);
		return s;
	} catch {
		return null;
	}
}
