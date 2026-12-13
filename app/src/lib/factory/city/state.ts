import type { EngineSave } from '../../game/engine/engine';
import type { FaultWindow } from '../../redundancy/fault';
import type { WorldEvent } from '../../game/world';
import type { SavedConnectionPool } from '../connection-pool';
import type { Layout, Transit } from './network';
import type {
	Consumer,
	Data,
	Fleet,
	Objects,
	Operation,
	Request,
	Snapshot,
	Stream,
	StreamKind,
} from './operations';
import type { Policy } from '../video';
import { newCityAccessState, type CityAccessResult } from './access';
import type { MonitorState } from '../monitor';
import { newCityScore } from './score';
import type { CacheLookup } from '../cache-policy';
export type CityEvent =
	| { kind: 'start' | 'arrive' | 'reply' | 'charge'; r: Request; node: string; wire?: Transit[]; returnIndex?: number; resume?: 'preview' | 'read' }
	| { kind: 'sync'; target: string; source: string; wire: Transit[]; data: Data; capturedAt?: number };
export type CitySample = {
	id: number;
	operation: Operation;
	ok: boolean;
	time: number;
	ms: number;
	detail: string;
	steps: string[];
	units: string[];
	access?: CityAccessResult;
	cacheLookup?: CacheLookup;
	headline?: { returned: number; expected: number; stale: boolean };
};
type Cache = { version: number; expires: number; dataset: string; recoveryEpoch?: number };
interface PolicySet {
	cache: boolean;
	readReplica: boolean;
	ttl: number;
	edge: boolean;
	limit: boolean;
	redirectLimitPerSecond?: number;
	atomic: boolean;
	idempotent: boolean;
	push: boolean;
	schedule: Policy;
	shards: number;
	sync: boolean;
}
export function initial(layout: Layout) {
	return {
		schema: 1,
		drillWindow: null as FaultWindow | null,
		layout,
		time: 0,
		serial: 0,
		/** The requests in flight of a save from before the city ran on the engine. A save now keeps them in `clock`. */
		events: [] as WorldEvent<CityEvent>[],
		/** The engine's clock and every event still to come, in a save. A running city keeps them in its engine. */
		clock: undefined as EngineSave<CityEvent, undefined> | undefined,
		/** The meters of the second a save was taken in, so the reopened city goes on with that second. */
		second: undefined as CitySecond | undefined,
		offered: 0,
		served: 0,
		failed: 0,
		outbox: [] as { from: string; kind: StreamKind; value: number; deleted?: boolean }[],
		undelivered: 0,
		coldReaders: {} as Record<string, number>,
		cost: 0,
		latencies: [] as number[],
		score: newCityScore(),
		samples: [] as CitySample[],
		lastManual: null as CitySample | null,
		accessSamples: [] as CitySample[],
		publicIssues: {} as Partial<Record<Operation, true>>,
		publicHealth: 'Awaiting traffic' as 'Awaiting traffic' | 'Serving' | 'Degraded' | 'No public replies',
		reportDegraded: false,
		monitor: undefined as MonitorState | undefined,
		lastToken: 0,
		paymentReceipts: {} as Record<number, { charge: number; correct: boolean }>,
		policy: {
			cache: true,
			readReplica: false,
			ttl: 6,
			edge: false,
			limit: false,
			atomic: true,
			idempotent: true,
			push: true,
			schedule: 'Previews first',
			shards: 1,
			sync: false,
		} as PolicySet,
		headlineDataset: null as string | null,
		latestShort: null as { writer: string; key: number } | null,
		surgeUntil: 0,
		surge: 'read' as Operation,
		dropAck: false,
		rateLimited: 0,
		hits: 0,
		misses: 0,
		origin: 0,
		duplicates: 0,
		duplicateCharges: 0,
		clicksProduced: 0,
		stockouts: 0,
		dbs: {} as Record<string, Data>,
		copies: {} as Record<string, Data>,
		vaults: {} as Record<string, Data>,
		snapshots: {} as Record<string, Snapshot[]>,
		lastRecovery: null as { at: number; source: string; deleted: boolean; versionsRolledBack: number } | null,
		caches: {} as Record<string, Cache>,
		edge: {} as Record<string, number>,
		edgeKeys: {} as Record<string, string>,
		fleets: {} as Record<string, Fleet>,
		sessions: {} as Record<
			string,
			{ connected: boolean; seen: number; live: number; recovered: number; wire: Transit[] }
		>,
		logs: {} as Record<string, Stream>,
		consumers: {} as Record<string, Consumer>,
		objects: {} as Record<string, Objects>,
		pools: {} as Record<string, SavedConnectionPool>,
		due: {} as Record<string, number>,
		lastRestored: 0,
		chargesLost: 0,
		faultSeconds: 0,
		routeFailures: 0,
		access: newCityAccessState(),
	};
}
/** What a second has used so far: each machine's load, each cable's sends, and which public operations failed or succeeded. */
export interface CitySecond {
	load: [string, number][];
	redirects: [string, number][];
	failures: [Operation, { count: number; target: string; detail: string }][];
	successes: [Operation, number][];
	cables: [string, number][];
	replies: [string, number][];
}
export type CityState = ReturnType<typeof initial>;
