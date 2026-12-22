// Plain data that says what each ploppable thing is. Behavior lives in the
// entity classes (entities.ts) and the floor (floor.ts); facts about a type
// live once, in its catalog entry (catalog.ts).

/** Deck axes are measured in tiles. Height is measured in native art pixels. */
export interface WorldPoint {
	readonly u: number;
	readonly v: number;
	readonly z: number;
}

export function atOffset(parent: WorldPoint, u: number, v: number, z: number): WorldPoint {
	return { u: parent.u + u, v: parent.v + v, z: parent.z + z };
}

/** The job a building does on the floor. One building type can serve
 * several roles; a placement picks one of them. */
export type Role = 'client' | 'app' | 'queue' | 'worker' | 'store' | 'cache' | 'cron';

/** What travels on a cable. A cable joins an output of one building to a
 * matching input of another. */
export type Protocol = 'http' | 'query' | 'job' | 'event' | 'record' | 'result';

/** The engine kind a building runs as in the installation builder. */
export type { EngineKind } from './engine-kinds';
import type { EngineKind } from './engine-kinds';
import { ruled } from '../resources/route-rules';

export type Tier = 'New Grad' | 'Junior' | 'Senior' | 'Staff';

/** Footprint in deck tiles (half tiles allowed), centered on the building's position.
 * Width runs along u, depth along v. Square bases omit depth. */
export interface Footprint {
	readonly tiles: number;
	readonly depth?: number;
}

interface PlaceableDef {
	readonly name: string;
}

export interface BuildingDef extends PlaceableDef {
	readonly category: 'Traffic' | 'Compute' | 'Storage' | 'Network' | 'Data';
	/** Roles this type can take. The first is the default. */
	readonly roles: readonly Role[];
	readonly footprint: Footprint;
	readonly inputs: readonly Protocol[];
	readonly outputs: readonly Protocol[];
	/** Which artwork family draws it. The renderer, never the sim, reads this. */
	readonly art: string;
	readonly postgres?: true;
	readonly storeModel?: import('../resources/store-model').StoreModel;
	/** Product badge art, for menus and the installation builder. */
	readonly badge?: string;
	/** Present when the installation builder sells this type. */
	readonly shop?: {
		readonly kind: EngineKind;
		readonly price: number;
		readonly tier: Tier;
	};
	/** A single gauge or terminal on a small plinth rather than a machine. */
	readonly instrument?: true;
	/** Present on server platforms: the module deck their modules stand on. */
	readonly deck?: DeckDef;
}

export interface DeckDef {
	readonly cols: number;
	readonly rows: number;
	/** Height of the module deck above the floor, in art pixels. */
	readonly rise: number;
	/** Height of each extra storey, in art pixels. */
	readonly storey: number;
	/** The most decks of its modules a platform stacks. */
	readonly storeys: number;
}

export interface ModuleDef extends PlaceableDef {
	/** How long a tray takes to travel onto the module from the one before, in simulated ms at CPU speed 1. */
	readonly moveMs: number;
	/** How long the module works on a tray once it is there, in simulated ms at CPU speed 1. */
	readonly workMs: number;
}

export interface CableDef extends PlaceableDef {
	/** Monthly lease of the cable itself. */
	readonly lease: number;
}

/** Records keep positions on the deck plane only. */
export interface PlaneRecord {
	readonly u: number;
	readonly v: number;
}
/**
 * How one module or building is set, where its type leaves a choice: the statement a Query or a Cron sends, the
 * endpoint a Cron's requests name, the rules and length of a Router. Unset, a Query asks nothing and a Router sends
 * requests to its outlets in turn.
 */
export interface PartConfig {
	readonly store?: import('../resources/store-model').StoreConfig;
	/** For a Query, fetch the whole page the request asks for, one row to a tray. */
	readonly page?: true;
	readonly statement?: import('../resources/statement').Statement;
	readonly endpoint?: string;
	/** For a trigger, the event it reacts to; a row change when unset. */
	readonly on?: 'change' | import('../service/request-path').EventName;
	/** For a Router (module or building) or a data router, where each request goes. */
	readonly routes?: import('../resources/route-rules').RouteRules;
	/** For a Router module, how many cells long it is: one outlet on the left of each, and one straight on. */
	readonly length?: number;
}
/** Whether a config sets anything. */
export const configured = (c: PartConfig) => !!c.page || !!c.statement || c.endpoint !== undefined || c.on !== undefined
	|| !!c.store || ruled(c.routes) || (c.length ?? 1) > 1;
export interface ModuleRecord {
	readonly id: string;
	readonly type: string;
	readonly config?: PartConfig;
	readonly cell: { readonly col: number; readonly row: number; readonly storey?: number };
	readonly direction: 'up' | 'right' | 'down' | 'left';
}
export interface BuildingRecord {
	readonly id: string;
	readonly type: string;
	readonly at: PlaneRecord;
	readonly role?: Role;
	/** Only when this building's footprint differs from its type's. */
	readonly size?: Footprint;
	readonly settings?: Readonly<Record<string, number>>;
	readonly config?: PartConfig;
	readonly modules?: readonly ModuleRecord[];
}
export interface CablePorts { readonly from?: string; readonly to?: string }
export interface CableRecord {
	readonly id: string;
	readonly type: string;
	readonly from: string;
	readonly to: string;
	readonly reply?: 'block';
	/**
	 * The module each end plugs into on a server platform, by id: an Ethernet module where requests come in, a Query
	 * where they go out. A floor fills them in when the cable is laid; an end on any other building has none.
	 */
	readonly ports?: CablePorts;
}
export interface FloorRecord {
	readonly buildings: readonly BuildingRecord[];
	readonly cables: readonly CableRecord[];
}
