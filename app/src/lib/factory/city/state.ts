import type { ObservedRevision } from '../../game/resources/observed-revision';
import type { EngineSave } from '../../game/engine/engine';
import type { FaultWindow } from '../../redundancy/fault';
import type { WorldEvent } from '../../game/world';
import type { Row } from '../../game/resources/rows';
import type { SavedConnectionPool } from '../connection-pool';
import type { Layout, Transit, WanBlock } from './network';
import type {
	Consumer,
	CollectionRequest,
	Data,
	CityRenderJob,
	Fleet,
	Objects,
	Operation,
	Request,
	Snapshot,
	Stream,
	StreamKind,
	UploadReceipt,
} from './operations';
import type { Policy } from '../video';
import { newCityAccessState, type CityAccessResult } from './access';
import type { MonitorState } from '../monitor';
import { newCityScore } from './score';
import type { CacheLookup } from '../cache-policy';
import type { RequestClass } from '../workload';
import { publicationHistory, type FeedReply, type Publication } from './publications';
import type { FilmAddress, FilmDispatch, FilmPickup, FilmPickupProfile, FilmRead, ScreeningProfile, ScreeningWave } from './film-delivery';
import type { RecordOffer, RecordReply, RecordRequest } from './linked-tables';
import type { RangeAction, RangeEvent, RangeMove } from './table-range';

/** Scheduled public calls. Protected operations also require an explicit actor. */
export interface CityWave extends Pick<RequestClass, 'from' | 'until' | 'perSecond' | 'rushes'> {
	readonly readers?: readonly string[];
	readonly authors?: readonly string[];
	/** Fixed release within each second for a precisely timed burst. */
	readonly arrivalMs?: number;
	readonly promiseMs?: number;
	/** Grade the customer's SQL receipt. This never selects the handler's write policy. */
	readonly requireReplicaAck?: boolean;
	readonly records?: readonly RecordOffer[];
	readonly edits?: readonly Row[];
	readonly writes?: readonly (import('./linked-tables').RecordMutation & { readonly edit: Row })[];
	readonly collection?: CollectionRequest;
	readonly operation: Exclude<Operation, 'private-report' | 'member-preview' | 'price-edit'>;
}

/** An installed unit, site or cable loses power during [start, end) in simulated ms. */
export interface CityOutage {
	readonly target: string;
	readonly start: number;
	readonly end: number;
}

/** Power commands share the world queue but never become application messages. */
export type CityClockEvent = CityEvent | { kind: 'outage'; target: string; online: boolean } |
	{ kind: 'range-command'; action: RangeAction };

export type CityEvent =
	| { kind: 'start' | 'instruction' | 'arrive' | 'reply' | 'charge' | 'pool-timeout' | 'wire-timeout'; r: Request; node: string; wire?: Transit[]; returnIndex?: number; resume?: 'preview' | 'read'; dropped?: boolean }
	| { kind: 'table-wait'; node: string; id: number }
	| { kind: 'table-query'; node: string; r: Request; startedAt: number; plan?: TableRead; stopped?: boolean }
	| { kind: 'row-train'; r: Request; train: import('./linked-tables').RowTrain }
	| { kind: 'result-train'; r: Request; train: import('./result-train').ResultTrain }
	| { kind: 'read-deadline'; key: number }
	| { kind: 'feed-publish'; source: string; target: string; post: Publication; wire: Transit[]; packet?: number }
	| { kind: 'feed-consume'; source: string; target: string; through: number; wire: Transit[]; packet?: number }
	| { kind: 'feed-copy'; target: string; packet?: number }
	| { kind: 'sync'; target: string; source: string; wire: Transit[]; data: Data; capturedAt?: number; packet?: number }
	| ({ kind: 'commit-arrival' } | { kind: 'commit-apply' }) & { r: Request; target: string; source: string; wire: Transit[]; data: Data }
	| CityRenderEvent
	| RangeEvent
	| { kind: 'film-fallback'; key: string }
	| { kind: 'film-notice'; key: string; part: number; wire: Transit[]; packet?: number; dispatch?: FilmDispatch; route?: Transit[][]; dropped?: boolean }
	| { kind: 'film-publish'; address: FilmAddress; log: string; wire: Transit[]; packet?: number }
	| { kind: 'film-published'; address: FilmAddress; log: string; wire: Transit[]; packet?: number }
	| { kind: 'film-consume'; dispatch: FilmDispatch; packet?: number }
	| { kind: 'film-commit'; dispatch: FilmDispatch; packet?: number }
	| { kind: 'render-dispatch' };
export interface TableRead {
	readonly found: readonly Row[];
	readonly examined: number;
}
export interface SqlWork {
	active: number;
	waiting: { r: Request; at: number }[];
}

export interface CityRenderEvent {
	kind: 'render';
	store: string;
	film: number;
	rendition: CityRenderJob['type'];
	attempt: number;
	phase: 'outbound' | 'encoding' | 'returning';
	wire?: Transit[];
}
export interface ReaderVisit {
	name: string;
	known?: ObservedRevision;
	knownHeadline?: ObservedRevision;
}
export interface RoofSplit {
	parent: Request;
	arrivals: { request: Request; at: number; socket?: number; failure?: string; pool?: string }[];
}
export interface CityRouteFailure {
	kind: 'interrupted-host' | 'no-app-route';
	station: string;
}
export type CityWanFailure = WanBlock | { link: string; kind: 'interrupted' };
export interface UploadIntent {
	intent?: number;
	order: number;
	started: number;
	store?: string;
}
export interface CityUpload extends UploadIntent {
	intent: number;
	elapsed?: number;
	receipt?: UploadReceipt;
}
export type CitySample = {
	promiseMs?: number;
	collection?: CollectionRequest;
	requireReplicaAck?: boolean;
	edit?: Row;
	mutation?: import('./linked-tables').RecordMutation;
	savedRow?: Row;
	committed?: boolean;
	records?: { request: RecordRequest; expected: RecordReply; returned?: RecordReply };
	manual?: boolean;
	offerOrdinal?: number;
	reader?: ReaderVisit;
	observedRevision?: boolean;
	observedHeadline?: boolean;
	feedRegression?: boolean;
	poolTimeout?: string;
	admissionRefusal?: string;
	routeFailure?: CityRouteFailure;
	wanFailure?: CityWanFailure;
	roof?: import('./application-roof').MachineRun;
	handler?: string;
	timing?: { network: number; wait: number; query: number; cpu?: number; cpuWait?: number; replicaApply?: number };
	sqlCommit?: Request['sqlCommit'];
	quality?: ReturnType<typeof import('./score').replyQuality>;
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
	feed?: FeedReply;
	post?: number;
	upload?: CityUpload;
	screening?: number;
	film?: { address: FilmAddress; requestedAt: number; reply?: FilmRead };
};
export interface ReadAttempt {
	caller?: Request;
	readonly remote: Request;
	readonly target: string;
	readonly waitMs: number;
	replyAt?: number;
	lost?: { detail: string; at: number };
}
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
export function initial(layout: Layout, traffic?: readonly CityWave[]) {
	return {
		schema: 1,
		traffic,
		/** Logical datasets, preserved across primary promotion. Unbound operations use the app's route. */
		owners: {} as Partial<Record<Operation, string>>,
		drillWindow: null as FaultWindow | null,
		outages: [] as CityOutage[],
		/** Only these targets were actually switched off by a scheduled command. */
		outageCuts: [] as string[],
		layout,
		rangeMove: undefined as RangeMove | undefined,
		time: 0,
		serial: 0,
		scheduledRequests: 0,
		/** The requests in flight of a save from before the city ran on the engine. A save now keeps them in `clock`. */
		events: [] as WorldEvent<CityEvent>[],
		/** The engine's clock and every event still to come, in a save. A running city keeps them in its engine. */
		clock: undefined as EngineSave<CityClockEvent, undefined> | undefined,
		/** The meters of the second a save was taken in, so the reopened city goes on with that second. */
		second: undefined as CitySecond | undefined,
		offered: 0,
		served: 0,
		failed: 0,
		publications: publicationHistory(),
		readerMemory: {} as Record<string, ObservedRevision>,
		roofSplits: {} as Record<number, RoofSplit>,
		readAttempts: {} as Record<number, ReadAttempt>,
		readDeadlineMeters: {} as Record<string, { expired: number; lateReplies: number }>,
		outbox: [] as { from: string; kind: StreamKind; value: number; deleted?: boolean; post?: Publication }[],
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
	encoderLastStore: {} as Record<string, string>,
		filmPickups: {} as Record<string, FilmPickup>,
		filmPickupProfile: undefined as FilmPickupProfile | undefined,
		screeningProfile: undefined as ScreeningProfile | undefined,
		screenings: [] as ScreeningWave[],
		pools: {} as Record<string, SavedConnectionPool>,
		sqlWork: {} as Record<string, SqlWork>,
		returnWells: {} as Record<string, number>,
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
	admissionRefusals?: [string, number][];
	redirects: [string, number][];
	failures: [Operation, { count: number; target: string; detail: string }][];
	successes: [Operation, number][];
	cables: [string, number][];
	replies: [string, number][];
}
export type CityState = ReturnType<typeof initial>;
