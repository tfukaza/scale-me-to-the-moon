import type { HostPhase } from '../../game/infrastructure/capacity';
import type { Image } from '../../game/infrastructure/plan';
import type { Grid, Trace } from '../../game/resources/module-grid';
import type { Mark } from '../../game/packet-mark';
import type { Schedule } from './schedule-trace';
import type { DispatchPolicy } from '../../game/work-queue';
import type { BuildingType } from '../../game/placeables/catalog';
import type { Role } from '../../game/placeables/defs';
export type { Mark };
/** Each station owns physical sockets. A pin's value is its position, independent of translated labels. */
export type Machine = Role;
// A pad is one campaign building: its job (`kind`), and the catalog type
// it is (`type`). Generic pads leave `type` out and use the standard building
// for their job (see `padType`).
export interface Pad {
	type?: BuildingType;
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
/** What a socket controls, by kind. A socket sets at most one kind; a
 * socket with none is a plain choice of parts (a dial when `dial` is set).
 * To add a control, add its kind here and handle it where the kind is read. */
export interface ControlKinds {
	/** A numbered arc on the router, or a control on a migration participant. */
	ownerControl: number | 'copy' | 'catch' | 'verify' | 'switch';
	/** A roof cell, fitted on the conveyor grid, never through the equipment inspector. */
	programCell: true;
	/** A part fed into an assembly. */
	ingredient: { part: 'engine' | 'cone' | 'tank' | 'nozzle'; into: 'engine' | 'rocket' };
	/** A Pod control bolted to either the host or the workload template. */
	podControl: 'hardware' | 'purchase' | 'toleration' | 'parallel';
	/** Physical detents. The caption may be localized independently of these values. */
	podGauge: { axis: 'copies' | 'units' | 'minimum'; stops: readonly number[]; unitLabel?: string };
	/** Physical power feeds, in pin order. Captions can be localized. */
	powerZones: readonly string[];
	/** Capacity requested by each copy, independent of the replica count. */
	templateUnits: readonly number[];
	/** Rental policy on a host. The contact closes at the fitted time. */
	leaseClock: readonly ('warm' | 'automatic' | number)[];
	/** The same routing choice controls the local module and the remote path. */
	local: {
		host: number; machine: NonNullable<Mark['localWorkKind']>; value: 0 | 1;
		/** A removable gauge routes just this family of orders. */
		handoff?: { remote: number; part: number; name: string };
	};
	/** CPU capacity on each pin, for direct module placement. */
	coreSizes: readonly number[];
	/** A waiting rack fitted directly at the ground-level intake. */
	waitingRack: true;
}
export type ControlKind = keyof ControlKinds;
/** Each station owns physical sockets: one control on one pad. */
interface SocketBase {
	pad: number;
	title: string;
	options: readonly string[];
	help: string;
	/** Optional second endpoint. A cable fits position 1, position 0 unplugs. A dial can then select higher levels. */
	jack?: number;
	/** Hardware the player can place independently of this cable. A socket
	 * without a jack builds its own pad: pin 1 while the building stands. */
	construction?: 'both' | 'source' | 'target' | 'pad';
	/** Increasing equipment settings can be changed on the foundation. */
	dial?: boolean;
	/** Replica dial also operated directly from the service's mounted blades. */
	podDial?: boolean;
	/** The setting alone does not identify this control. */
	dialLabel?: boolean;
	/** On a palette card: the building type this control sits on. The setting
	 * is shared by every building of that type, and the derived card seats it
	 * on the first one (`pad` is -1 while none stands). */
	building?: BuildingType;
}
export interface Socket extends SocketBase, Partial<ControlKinds> {}
const kindSet: Record<ControlKind, true> = {
	ownerControl: true, programCell: true, ingredient: true, podControl: true, podGauge: true, powerZones: true,
	templateUnits: true, leaseClock: true, local: true, coreSizes: true, waitingRack: true,
};
/** Every control kind. A kind missing here fails the type check. */
export const controlKinds = Object.keys(kindSet) as readonly ControlKind[];
/** Each fitted switch drives the same socket as the detailed equipment view.
 * A filter's pin order may include older presets used by saved builds. */
export type FloorControl =
	| { kind: 'module' }
	| {
			kind: 'switch';
			label: string;
			settings?: readonly string[];
			output?: 'engine' | 'rocket';
			ingredient?: Socket['ingredient'];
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
	roof?: import('./roof-program').Roof;
	/** A construction contract stores the whole tile grid as its build. */
	shipyard?: import('../../shipyard/contracts').Contract;
	site?: SiteMap;
	/** Groups of one or two neighboring foundations, stacked as rows on a narrow floor. */
	aisles?: readonly (readonly [number] | readonly [number, number])[];
	cargo?: 'parts' | 'assemblies' | 'models' | 'order';
	id: string; // chapter id
	goal: number; // 1-based
	title: string;
	brief: string;
	/** Short promise for the folded order ticket. Full constraints stay in the brief. */
	promise?: string;
	lesson: string;
	pads: readonly Pad[]; // indexed from 0
	/** Installed fibers remain visible even when this run sends no packets. */
	links?: readonly (readonly [number, number])[];
	sockets: readonly Socket[];
	/** Optional on-machine controls in socket order. */
	controls?: readonly FloorControl[];
	start: readonly number[]; // socket positions or the starting construction grid
	/** Building types the player may place, any number of each. A card with a
	 * palette is built on the fly: its `pads` hold only the dock (pad 0), and
	 * its sockets are type-level settings plus the roof program. */
	palette?: readonly PaletteEntry[];
	/** The starting construction of a palette card. Defaults to the dock alone. */
	startBuild?: Build;
}
/** One building type in a scenario's palette (RollerCoaster Tycoon style). */
export interface PaletteEntry {
	readonly type: BuildingType;
	readonly kind: Machine;
	/** Base name. Later buildings of the type are numbered: "Node.js 2". */
	readonly name: string;
}
/** One placed building. Building 0 is always the card's dock. A null site is
 * seated by the floor on the first free lot. */
export interface PlacedBuilding {
	readonly id: number;
	readonly type: BuildingType | 'dock';
	readonly site: import('./construction').Site;
	/** A platform's surface in cells across and deep, one cell per floor tile. */
	readonly size?: import('../../game/resources/node-program').RoofSize;
	/** The modules on a platform's surface, row by row, `size.width` across. */
	readonly roof?: import('../../game/resources/module-grid').Grid;
	/** A local SQLite file fitted on the platform's corner. */
	readonly sqlite?: boolean;
}
/** A free-form construction: buildings in placement order and the fibers
 * between them, by building id. */
export interface Build {
	readonly buildings: readonly PlacedBuilding[];
	readonly cables: readonly { readonly a: number; readonly b: number }[];
}
export interface Check {
	/** Optional physical counter that also belongs on the machine. */
	resource?: 'cpu' | 'origin' | 'counter';
	/** A fixed charge belongs to the build, independent of any one request. */
	bill?: { text: string; pad?: number };
	/** A missing observation has no elapsed time to compare in the target panel. */
	unmeasured?: string;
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
	disks?: import('./mounted-disks').MountedDisks;
	scale?: import('./scale-trace').ScaleTrace;
	reads?: import('./cluster-reads').ClusterReads;
	assembly?: import('./assembly-orders').AssemblyReplay;
	streams?: readonly import('./stream-trace').StreamTicket[];
	jobs?: readonly import('./job-trace').JobLog[];
	addresses?: import('./address-trace').AddressLog;
	calendar?: import('./calendar-replay').CalendarReplay;
	dispatch?: import('./dispatch-board').DispatchReplay;
	ownership?: import('./ownership-board').OwnershipReplay;
	program?: import('./roof-program').ProgramReplay;
	/** Labels for the committed rows exposed by a keyed table's storage pockets. */
	keyedTable?: {
		readonly pad: number;
		readonly name: string;
		readonly keyLabel: string;
		readonly valueLabel: string;
		readonly addresses: readonly string[];
		readonly snapshots: readonly { at: number; rows: readonly import('../../game/packet-mark').StockItem[] }[];
	};
	reader?: 'ready' | 'unwired' | 'missing';
	installedPrograms?: readonly { pad: number; grid: Grid; width: number; traces: readonly Trace[] }[];
	/** One entry per customer intent. Separate from the equipment journal. */
	clients?: readonly import('../../game/resources/client').ClientReading[];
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
/** Keep discriminated unions intact when removing the curriculum and initial build. */
export type Application<T> = T extends OrderCard
	? Omit<T, 'id' | 'goal' | 'title' | 'brief' | 'promise' | 'lesson' | 'start' | 'startBuild'>
	: never;

export interface Line<T extends OrderCard = OrderCard> {
	cards: readonly T[];
	/** Optional same-board transfer after a clear. */
	extra?: ReadonlyMap<T, T>;
	run: (card: Application<T>, pins: readonly number[], seed: number) => Receipt;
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
	/** The specific constraint on an unambiguously selected machine. */
	blocked?: { host: number; by: 'gpu' | 'taint' };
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
	/** The measured hourly closes for a fixed press without a forecast selector. */
	pressHistory?: readonly import('./calendar-replay').Cohort[];
	/** Actual cluster placement after each change, in host capacity units. */
	host?: {
		capacity: number;
		/** Credits per second. Paid intervals are in simulated milliseconds. */
		lease?: { rate: number; spans: { from: number; until: number }[] };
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
				/** Logical service on the floor. Several services can share one host. */
				servicePad?: number;
				slot: number;
				offset: number;
				units: number;
				ready: boolean;
				image?: Image;
				/** Accelerator required by the placement, independent of the host hardware. */
				gpu?: boolean;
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
	initialShelf?: Mark['shelf'];
	/** A complete machine history when the journal keeps only selected examples. */
	activity?: readonly Mark[];
	/** The reader copies retained entries, including when it has no current subscription. */
	retainedLog?: boolean;
	/** A log with its own optional batch consumer. */
	batches?: import('../../game/resources/batch-journal').BatchJournal;
	lanes?: 1 | 2;
	/** Independent storage processors, including the main lift. */
	diskLanes?: number;
	/** Physically separate stores with independent reservation histories. */
	diskBank?: import('./disk-bank').DiskBank;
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
	/** Reserved floor space without a physical machine or any controls. */
	vacant?: boolean;
	/** A partially connected consumer cannot perform its full job. */
	missingPort?: 'input' | 'output';
	/** The replica has a feed but no clients routed to it. */
	copyOnly?: boolean;
	/** Physical capacity, including fitted positions lost to an outage. */
	installedSlots?: number;
	tier?: number;
	/** Independent local processors. A faster single CPU still has one deck. */
	localCpus?: number;
	/** An installed worker subscription remains visible between deliveries. */
	subscribedTo?: number;
}
