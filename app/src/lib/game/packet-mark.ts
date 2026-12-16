import type { PackingSlip } from './resources/packing-slip';
import type { Inspection, RequestSlip } from './resources/order';
import type { ModuleInterval } from './resources/module-line';

export interface ModelTray {
	readonly rows: readonly { id: number; left: number; right: number }[];
	readonly left: readonly number[];
	readonly right: readonly number[];
	readonly linkedLeft: boolean;
	readonly linkedRight: boolean;
	/** Components of the inner assembly. A number is the key index on a
	 * metal tag. Absent fields contain a copy of the part. */
	readonly recipe?: {
		readonly engines: readonly {
			tank?: number;
			nozzle?: number;
			/** Resolved part revisions at pickup, independent of the row keys. */
			tankRevision: number;
			nozzleRevision: number;
		}[];
		readonly focus?: number;
		/** Delivered wells that failed inspection, retained as the next crew arrives. */
		readonly rejected?: readonly number[];
		readonly rejectedSpares?: readonly number[];
		readonly unchanged?: boolean;
		/** Preflight rocket lowering in the rear well as the first spare arrives. */
		readonly withdrawal?: number;
		/** Changed engines that the press must finish before sending this write. */
		readonly rebuilds?: number;
		/** The same affected plan resolved in this version of the inventory. */
		readonly editModel?: number;
		readonly changes: readonly ('tank' | 'nozzle' | 'cone')[];
		readonly engineWrites: number;
		readonly productWrites: number;
		readonly affected: number;
		readonly reads: number;
	};
	readonly engineOnly?: boolean;
	/** Standalone components already delivered alongside this order. */
	readonly spares?: readonly number[];
	readonly models: readonly number[];
	readonly description: string;
	readonly inspected: readonly number[];
	readonly edit?: 'refresh' | 'master' | 'copy' | 'index' | 'commit';
	readonly socket?: number;
}
export interface Joint {
	readonly left: number;
	readonly right: number;
	readonly leftBand?: number;
	readonly rightBand?: number;
	readonly tank: number;
	readonly nozzle: number;
	readonly well: number;
	readonly matches: boolean;
	readonly wanted: boolean;
	readonly details: string;
}
export interface Mark {
	/** Recorded at the decision point. A refusal at a later service
	 * returns through an open gate and is not a refusal here. */
	gate?: 'forward' | 'refuse' | 'unwired' | 'split' | 'return';
	/** Sender ownership ends when serialization completes, before the fiber hop. */
	adapter?: { readonly slot: number; readonly start: number; readonly end: number };
	roundTripMs?: number;
	/** Optional receipt caption when the promise spans more than one request. */
	deliverySummary?: string;
	bufferFull?: 'sender' | 'intake';
	/** The broker can hold two different deliveries of the same business key. */
	deliveryId?: number;
	/** A reader advances on a retained log without removing the receipt.
	 * Entry identifies the append. Slot is its zero-based place on the roll,
	 * just before removal for expiry. Retained counts rows after the event. */
	log?: {
		readonly action: 'append' | 'expire' | 'skip' | 'pickup';
		readonly entry: number;
		readonly slot: number;
		readonly retained: number;
	};
	/** Earliest instant this failed delivery may leave the broker again. */
	retryAt?: number;
	/** Physical source queue, independent of the parcel's service class. */
	lane?: 0 | 1;
	request?: RequestSlip;
	/** The original dispatch during a worker visit or retry, before a verdict exists. */
	inFlight?: RequestSlip;
	/** A ledger observation, work in progress or a save receipt is distinct from a shipment. */
	stage?:
		| 'Incoming'
		| 'Ledger'
		| 'Handoff'
		| 'Held'
		| 'Stored'
		| 'Deleted'
		| 'Discarded'
		| 'Save receipt'
		| 'Processing'
		| 'Refused'
		| 'Encoded'
		| 'Blocked'
		| 'Queued'
		| 'Result';
	order?: Inspection;
	/** Ordered paper records use their stamped key instead of a part silhouette. */
	contents?: 'receipts';
	/** Evidence to inspect at the responsible station. The delivery keeps its real endpoint. */
	diagnosis?: { readonly pad: number; readonly summary: string };
	/** A sampled input to this delivery, kept distinct from the customer's verdict. */
	input?: { label: string; text: string; order: Inspection; empty?: string; at?: number };
	band?: number;
	comparison?: Joint;
	models?: ModelTray;
	component?: number;
	assembly?: 'engine' | 'rocket' | 'stored';
	/** The following stroke uses this product on the same anvil. */
	holdAssembly?: boolean;
	/** Slots with a physical item that failed the revision check. */
	stale?: readonly number[];
	/** Contents of this customer's saved box before serving this exact request. */
	stored?: { slip: PackingSlip; stale: readonly number[]; text: string };
	connector?: number;
	pair?: Joint;
	assemblies?: readonly Joint[];
	/** A returned page can be incomplete or late even though it reached the dock. */
	slip?: PackingSlip;
	wipe?: boolean;
	/** Take the original off the shelf during this reservation. Purge
	 * records the committed removal, which can be later than pickup. */
	withdrawal?: boolean;
	purge?: boolean;
	/** Physical record identity when key tracks an individual request or delivery. */
	stockKey?: number;
	/** The observed contents after a transform, independent of storage and revision. */
	product?: 'encoded' | 'rendered';
	/** A conditional row change takes effect only at the end of the visit.
	 * A rejected ticket leaves the current hold intact. */
	stock?: {
		readonly row: string;
		readonly buyer: string;
		readonly ticket: string;
		readonly action: 'hold' | 'pickup';
		readonly accepted: boolean;
		readonly expiry: number;
		readonly sold: boolean;
	};
	/** Exact address selected in the exposed cache snapshot. A miss selects -1. */
	cacheSlot?: number;
	/** Actual exposed stock after a cache mutation or when a storage slot opens. */
	shelf?: readonly { key: number; version: number; expires?: number }[];
	queue?: { pool: number; processor: number; service: number };
	/** The storage operation requested at admission, before the row is looked up. */
	waitingFor?: 'read' | 'write' | 'replication';
	/** Actual processor reservation at the disk, independent of connection count. */
	diskLane?: number;
	/** A keyed operation can wait for the same cache port as an earlier fill. */
	cacheWork?: { start: number; end: number };
	/** Position in a finite set of writes, including the master at index zero. */
	batch?: { readonly index: number; readonly total: number };
	/** Physical CPU socket reserved on this pad, zero-based even across empty bays. */
	cpu?: number;
	/** A single admitted load, including the wait, intake and any tool work on its CPU. */
	hostVisit?: {
		readonly arrived: number;
		readonly start: number;
		readonly end: number;
		readonly lane: number;
		readonly action: 'read' | 'process' | 'forward';
	};
	/** Host attachment occupied by this exact service interval. */
	localWorkKind?: 'sqlite' | 'ffmpeg' | 'celery' | 'blender';
	/** Destination chosen at dispatch, before the next machine admits the call. */
	routeTo?: number;
	/** Address stamp read at dispatch, even on an empty pallet. */
	routeStamp?: number;
	/** CPU intervals in execution order. A gap is time waiting for the next stage. */
	localWork?: readonly ModuleInterval[];
	/** Active local tools before dispatch to a key owner. */
	routeVia?: 'filter' | 'filter-router';
	/** Local access and lookup tools actually visited by this request, in order. */
	accessPath?: {
		readonly first: 'filter' | 'clone';
		readonly next?: 'filter' | 'clone';
		readonly refused: boolean;
		readonly restricted?: boolean;
		readonly probe?: { readonly depart: number; readonly returned: number };
	};
	/** Sources actually queried during a lookup or combined on its outgoing reply. */
	readVia?: 'filter' | 'clone' | 'both';
	/** CPU reservations for this exact visit, including the two halves of
	 * a shared batch. A read can remain in storage between reservations. */
	readerWork?: readonly ReaderSpan[];
	/** Actual Redis round trip for this request, including hits without a SQL leg. */
	readProbe?: { readonly depart: number; readonly returned: number };
	/** Snapshot at the first reader's output, before the next lookup. */
	handoff?: { source: 'filter' | 'clone'; by: number; full: boolean };
	/** Origin of a failed delivery. The receipt itself still arrives at the dock. */
	routeFault?: {
		pad: number;
		kind: 'reversed' | 'missing' | 'duplicate' | 'unwired' | 'owner' | 'skipped' | 'echo' | 'reply';
		output?: number;
		source?: 'filter' | 'clone';
		/** Store actually visited by this tray, even when its kit was missing. */
		destination?: number;
	};
	urgent?: boolean;
	at: number; // ms in the shared engine, sorted by time
	pad: number;
	op: 'read' | 'write' | 'drop' | 'wait' | 'work' | 'reply' | 'copy' | 'off';
	key: number; // trays use 3 shapes, any nonnegative integer
	text: string; // physical explanation of this particular event
	departed?: number; // recorded pickup time at the source when the transfer has its own leg
	/** Fiber arrival, when the observation at this station is recorded after a wait or service. */
	arrived?: number;
	/** The fiber was severed in transit. The planned arrival is never delivered. */
	cutAt?: number;
	/** A packet could not leave, reach its receiver or survive a failure.
	 * Detection can precede the timeout reported by this journal entry. */
	loss?: {
		kind: 'unsent' | 'offline' | 'interrupted' | 'link' | 'refused';
		at: number;
		from: number;
		to?: number;
		departed?: number;
		due?: number;
	};
	from?: number; // fiber from another pad for this handoff
	/** A cut from this endpoint to pad. Neither endpoint is itself offline. */
	cutFrom?: number;
	version?: number;
	until?: number; // end of sustained work, optional
	/** Actual due time if the journal interval stops at the closing bell. */
	serviceEnd?: number;
	/** Local hardware slot chosen by the worker pool. */
	workerSlot?: number;
	/** The decoder can start streaming while the same slot remains occupied. */
	firstTokenAt?: number;
	/** Records the outcome of an earlier timed operation without starting another one. */
	completesService?: boolean;
}

export interface ReaderSpan {
	readonly source: 'filter' | 'clone';
	readonly phase: 'prep' | 'pack';
	readonly arrive: number;
	readonly start: number;
	readonly end: number;
}

/** Uploading parts can return a paper receipt. A slip on the return leg
 * must never replace the contents of the original request. */
export function packetContents(mark: Mark | undefined, outgoing: boolean) {
	if (outgoing && mark?.request && mark.request.object !== 'Receipt') return undefined;
	return mark?.contents;
}
