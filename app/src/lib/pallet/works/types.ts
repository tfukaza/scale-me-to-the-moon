import type { HostPhase } from '../../game/infrastructure/capacity';
import type { Image } from '../../game/infrastructure/plan';
import type { Mark } from '../../game/packet-mark';
import type { Schedule } from './schedule-trace';
import type { DispatchPolicy } from '../../game/work-queue';
export type { Mark };
/** Each station owns physical sockets. A pin's value is its position, independent of translated labels. */
export type Machine = 'client' | 'app' | 'queue' | 'worker' | 'store' | 'cache' | 'replica' | 'cron';
export interface Pad {
	/** A scheduling template and its row of Pod stamps share a platform. */
	templateDeck?: boolean;
	/** The platform targeted by this control. It can be out of free
	 * slots even though the controller itself has room. */
	controlHost?: number;
	kind: Machine;
	name: string;
	/** Another instance of the same application can edit its shared configuration. */
	settingsFrom?: number;
	/** Shared application tools and outgoing routes. Each host keeps its own CPU and client cable. */
	routesFrom?: number;
}
export interface Socket {
	/** The control is bolted to either the host or the workload template. */
	podControl?: 'hardware' | 'purchase' | 'toleration' | 'parallel';
	/** Physical detents. The caption may be localized independently of these values. */
	podGauge?: { axis: 'copies' | 'units' | 'minimum'; stops: readonly number[]; unitLabel?: string };
	/** Physical power feeds, in pin order. Captions can be localized. */
	powerZones?: readonly string[];
	/** The same routing choice controls the local module and the remote path. */
	local?: { host: number; machine: NonNullable<Mark['localWorkKind']>; value: 0 | 1 };
	/** Fitted by default only when opening a build from before these sockets existed. */
	legacyPin?: number;
	/** Repeat the editable roof and its local connections on the same host. */
	floorScale?: boolean;
	/** CPU capacity on each pin, for direct module placement. */
	coreSizes?: readonly number[];
	/** Clock rate changes operation durations independently of floor count. */
	cpuSpeed?: boolean;
	stackOnly?: boolean;
	/** A waiting rack is fitted directly at the ground-level intake. */
	waitingRack?: boolean;
	/** Routes reads accompanied by a previous save receipt. */
	receiptRoute?: boolean;
	/** The mask mounted on the direct reader's selector. */
	readSelection?: boolean;
	/** Membership rule carried by the access Filter when it is installed. */
	accessPolicy?: boolean;
	/** Optional second endpoint. A cable fits position 1, position 0 unplugs. A dial can then select higher levels. */
	jack?: number;
	/** Extra hourly rent for this subscription, independent of cable length. */
	subscriptionRent?: number;
	/** Hardware the player can place independently of this cable. */
	construction?: 'both' | 'source' | 'target';
	/** A physical part or payload at each setting. Also mounts directly on the machine. */
	faces?: readonly number[];
	/** Increasing equipment settings can be changed on the foundation. */
	dial?: boolean;
	/** The setting alone does not identify this control. */
	dialLabel?: boolean;
	/** A local lead, indexed by source and destination bay. The default path returns the result. */
	patch?: { from: number; to: number; reversible?: boolean; peerPin?: 1 | 2 };
	module?: {
		input:
			| 'loaded'
			| 'empty'
			| 'return'
			| 'cpu'
			| 'blueprint'
			| 'package'
			| 'stamp-cpu'
			| 'read-cpu'
			| 'access-cpu';
		/** Saved pin order can vary by bay. Always move the actual tool. */
		tools?: readonly ('empty' | 'filter' | 'router' | 'clone')[];
		parts: readonly string[];
		/** Physical A and B terminals for a two-output Router. */
		outputs?: readonly [number, number];
		sprites: readonly number[];
	};
	toggles?: readonly string[];
	/** Show the number of subscriber boxes for each part. */
	reach?: boolean;
	symbols?: readonly { name: string; part: number; reach?: number }[];
	pad: number;
	title: string;
	options: readonly string[];
	help: string;
}
/** Each fitted switch drives the same socket as the detailed equipment view.
 * A filter's pin order may include older presets used by saved builds. */
export type FloorControl =
	| { kind: 'module' }
	| {
			kind: 'switch';
			label: string;
			settings?: readonly string[];
			output?: 'engine' | 'rocket';
			ingredient?: { part: 'engine' | 'cone' | 'tank' | 'nozzle'; into: 'engine' | 'rocket' };
	  }
	| {
			kind: 'filter';
			label: string;
			masks: readonly number[];
			keys: readonly { bit: number; name: string; part?: number; size?: number; count?: number }[];
	  };
/** Large sites keep the same registered homes across viewport changes. */
export interface SiteMap {
	readonly width: number;
	readonly height: number;
	readonly anchors: readonly { x: number; y: number }[];
	readonly sections: readonly { name: string; pads: readonly number[] }[];
}
export interface OrderCard {
	site?: SiteMap;
	cargo?: 'parts' | 'assemblies' | 'models' | 'order';
	id: string; // chapter id
	goal: number; // 1-based
	title: string;
	brief: string;
	/** Short promise for the folded order ticket. Full constraints stay in the brief. */
	promise?: string;
	lesson: string;
	pads: readonly Pad[]; // indexed from 0
	/** Layouts with this many foundations predate the appended pads. */
	previousPadCount?: number;
	/** Installed fibers remain visible even when this run sends no packets. */
	links?: readonly (readonly [number, number])[];
	sockets: readonly Socket[];
	/** Optional on-machine controls in socket order. */
	controls?: readonly FloorControl[];
	start: readonly number[]; // indices into options
}
export interface Check {
	/** Optional physical counter that also belongs on the machine. */
	resource?: 'cpu';
	/** A fixed charge belongs to the build, independent of any one request. */
	bill?: { text: string; pad?: number };
	/** Index of the sampled event that explains this measurement. */
	focus?: number;
	/** Inclusive deadline for this result, in simulated milliseconds from the start. */
	dueAt?: number;
	name: string;
	value: number;
	target: number;
	max?: boolean; // at most. Default is at least
	unit?: string;
}
export interface Receipt {
	/** Measured by source, even when a second pool finishes the work. */
	connected?: number;
	rooms?: readonly { pad: number; missing: number; waves: readonly { sent: number; onTime: number }[] }[];
	/** First database snapshot of an order wave competing with a batch commit. */
	revision?: {
		readonly sent: number;
		readonly delay: number;
		readonly read: number;
		readonly write: number;
		readonly queued?: number;
		readonly committed: number;
	};
	/** Optional packet stops for the cutaway, including internal handoffs. */
	stops?: readonly number[];
	fitted?: readonly Fitted[];
	/** The particular delivery worth comparing after a clear, and any workload breakdown. */
	review?: { box: Mark; note?: string; onlyHere?: boolean };
	marks: Mark[];
	checks: Check[];
	duration: number; // ms
}
export interface Line<T extends OrderCard = OrderCard> {
	cards: readonly T[];
	/** Optional same-board transfer after a clear. */
	extra?: ReadonlyMap<T, T>;
	run: (card: T, pins: readonly number[], seed: number) => Receipt;
}

/** What the scheduler requested, admitted and left waiting at one instant.
 * A Pod in startup is already placed, even though it is not ready yet. */
export interface PodState {
	at: number;
	desired: number;
	starting: number;
	ready: number;
	pending: number;
	reason: string;
	rollout?: string;
	failed?: number;
}

export interface Fitted {
	/** Visits to the service, before journal sampling. A wait is an
	 * admission that started later, never a refusal or a late reply. */
	admissions?: { reached: number; waited: number; refused: number; events: Mark[] };
	controller?: PodState[];
	/** Reservation for each copy of a fixed service sharing a variable rack. */
	fixedPods?: { units: number; base: number; maximum: number };
	schedule?: Schedule;
	/** Actual cluster placement after each change, in host capacity units. */
	host?: {
		capacity: number;
		power?: { id: string; zone: string };
		assembly?: boolean;
		busy?: [start: number, end: number, slot: number][];
		/** Confirmed replies and the physical collector on this host. */
		prints?: [at: number, slot: number][];
		/** Representative reads with a measured reservation and a returned revision. */
		reads?: { id: number; slot: number; start: number; end: number; queued: boolean; version: number }[];
		placements: {
			at: number;
			phase: HostPhase;
			draining: number;
			used?: number;
			waiting?: { units: number; free: number; pad: number };
			pods: readonly {
				id: number;
				group: string;
				slot: number;
				offset: number;
				units: number;
				ready: boolean;
				image?: Image;
				sidecar?: boolean;
				version?: number;
				failed?: boolean;
				draining?: boolean;
			}[];
		}[];
	};
	/** Includes the active send, excludes calls already on the wire. */
	sendSlots?: number;
	/** Visible rows before the first packet, restored on rewind. */
	initialShelf?: readonly { key: number; version: number }[];
	/** A complete machine history when the journal keeps only selected examples. */
	activity?: readonly Mark[];
	/** The reader copies retained entries, including when it has no current subscription. */
	retainedLog?: boolean;
	lanes?: 1 | 2;
	/** Independent storage processors, including the main lift. */
	diskLanes?: number;
	/** Installed request processors, including idle and offline copies. */
	cores?: {
		readonly count: number;
		readonly stackOnly?: boolean;
		readonly fixed?: boolean;
		readonly tool: 'store' | 'clone' | 'both';
		readonly rack?: number;
	};
	policy?: Readonly<DispatchPolicy>;
	/** Broker lanes in the order this consumer can take work. */
	sources?: readonly (0 | 1)[];
	/** Independent subscriptions on one deck, in physical workerSlot order. */
	slotSources?: readonly (0 | 1)[];
	/** Dedicated object store. The two encoder feeds own matching windows. */
	bucketSources?: readonly number[];
	/** A local output socket or a colocated archive. An archive can run without an encoder. */
	encoder?: { readonly slots: number; readonly archive: boolean };
	/** Replay positions of parcels emitted by this machine. */
	dispatches?: readonly number[];
	offline?: boolean;
	/** A partially connected consumer cannot perform its full job. */
	missingPort?: 'input' | 'output';
	/** The replica has a feed but no clients routed to it. */
	copyOnly?: boolean;
	tier?: number;
	/** Independent local processors. A faster single CPU still has one deck. */
	localCpus?: number;
	/** An installed worker subscription remains visible between deliveries. */
	subscribedTo?: number;
}
