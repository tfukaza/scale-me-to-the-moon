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
	/** Product badge art, for menus and the installation builder. */
	readonly badge?: string;
	/** Present when the installation builder sells this type. */
	readonly shop?: {
		readonly kind: EngineKind;
		readonly price: number;
		readonly tier: Tier;
		/** For caches: whether a miss is fetched by the cache or by the caller. */
		readonly cacheMode?: 'read-through' | 'cache-aside';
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
}

export interface ModuleDef extends PlaceableDef {
	/** Packets cross a module in this many simulated milliseconds. */
	readonly durationMs: number;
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
 * How one module or building is set, where its type leaves a choice: the endpoint a Filter matches, the statement a
 * Query or a Cron sends, the endpoint a Cron's requests name. Unset, a Filter splits loaded trays from empty ones and
 * a Query asks nothing.
 */
export interface PartConfig {
	readonly match?: string;
	/** For a Query, fetch the whole page the request asks for, one row to a tray. */
	readonly page?: true;
	readonly statement?: import('../resources/statement').Statement;
	readonly endpoint?: string;
	/** For a trigger, the event it reacts to; a row change when unset. */
	readonly on?: 'change' | import('../service/request-path').EventName;
	/** For a load balancer or a data router, the buildings each endpoint or statement verb goes to. */
	readonly routes?: import('../resources/routes').Routes;
}
/** Whether a config sets anything. */
export const configured = (c: PartConfig) => c.match !== undefined || !!c.page || !!c.statement || c.endpoint !== undefined || c.on !== undefined || (!!c.routes && Object.keys(c.routes).length > 0);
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
/** Where a cable plugs into a server platform: the wall it leaves through and the cell along that wall, counted
 * from the low end. It only says where the fiber is drawn, never what the service does. */
export interface CableSeat {
	readonly side: 'u-' | 'u+' | 'v-' | 'v+';
	readonly cell: number;
}
export interface CableRecord {
	readonly id: string;
	readonly type: string;
	readonly from: string;
	readonly to: string;
	readonly reply?: 'block';
	readonly seats?: { readonly from?: CableSeat; readonly to?: CableSeat };
}
export interface FloorRecord {
	readonly buildings: readonly BuildingRecord[];
	readonly cables: readonly CableRecord[];
}
