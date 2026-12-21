// Every ploppable thing on a floor is a Placeable: a type definition from
// the catalog, an identity, and one world position. The camera projects
// that position; a renderer chosen by the definition's art draws it.
import { atOffset, type BuildingDef, type BuildingRecord, type CableDef, type CablePorts, type CableRecord, type Footprint, type PartConfig,
	type ModuleDef, type ModuleRecord, type Role, type WorldPoint } from './defs';
import { buildingDef, cables, modules, type CableType, type ModuleType } from './catalog';

export abstract class Placeable<D> {
	constructor(readonly id: string, readonly type: string, readonly def: D) {}
	abstract worldPosition(): WorldPoint;
}

export class Building extends Placeable<BuildingDef> {
	readonly settings = new Map<string, number>();
	/** What the building sends, for one that sends requests of its own (a Cron). */
	config?: PartConfig;
	readonly role: Role;
	/** `size` overrides the catalog footprint for this one building, such as
	 * a platform that was resized. */
	constructor(id: string, type: string, public at: WorldPoint, role?: Role, public size?: Footprint) {
		const def = buildingDef(type);
		super(id, type, def);
		if (role && !def.roles.includes(role)) throw new RangeError(type + ' cannot serve as ' + role);
		this.role = role ?? def.roles[0];
	}
	worldPosition() {
		return this.at;
	}
	footprint(): Required<Footprint> {
		const { tiles, depth = tiles } = this.size ?? this.def.footprint;
		return { tiles, depth };
	}
	setting(key: string, fallback = 0) {
		return this.settings.get(key) ?? fallback;
	}
	/** True when the two footprints share any tile, or come closer than
	 * `gap` tiles. */
	overlaps(at: WorldPoint, footprint: Footprint, gap = 0) {
		const own = this.footprint();
		const { tiles, depth = tiles } = footprint;
		return Math.abs(this.at.u - at.u) < (own.tiles + tiles) / 2 + gap &&
			Math.abs(this.at.v - at.v) < (own.depth + depth) / 2 + gap;
	}
	toRecord(): BuildingRecord {
		const settings = this.settings.size ? Object.fromEntries(this.settings) : undefined;
		return {
			id: this.id, type: this.type, at: { u: this.at.u, v: this.at.v },
			...(this.role !== this.def.roles[0] ? { role: this.role } : {}),
			...(this.size ? { size: this.size } : {}),
			...(settings ? { settings } : {}),
			...(this.config ? { config: this.config } : {}),
		};
	}
}

/** A server platform: a building with a module deck that carries modules. */
export class Platform extends Building {
	readonly modules: Module[] = [];
	/** Module cells across and deep: one cell per tile of a platform sized when it
	 * was placed, otherwise the catalog's grid. */
	readonly grid: { readonly cols: number; readonly rows: number };
	constructor(id: string, type: string, at: WorldPoint, role?: Role, size?: Footprint,
		grid?: { readonly cols: number; readonly rows: number }) {
		super(id, type, at, role, size);
		const deck = this.def.deck;
		if (!deck) throw new RangeError(type + ' has no module deck');
		const own = size && this.footprint();
		this.grid = grid ?? (own ? { cols: Math.round(own.tiles), rows: Math.round(own.depth) } : { cols: deck.cols, rows: deck.rows });
	}
	/** How many decks of its modules the platform stacks, from its `storeys` setting. Each deck runs its own trays. */
	get storeys() {
		return Math.min(this.def.deck!.storeys, Math.max(1, Math.round(this.setting('storeys', 1))));
	}
	/** The center of a module cell on the deck. Cells divide the footprint
	 * evenly, centered on the platform; each storey stacks one step higher. */
	cellPosition(cell: Module['cell']): WorldPoint {
		const { cols, rows } = this.grid;
		const { rise, storey } = this.def.deck!;
		const { tiles, depth } = this.footprint();
		const du = (cell.col + 0.5) * tiles / cols - tiles / 2;
		const dv = (cell.row + 0.5) * depth / rows - depth / 2;
		return atOffset(this.at, du, dv, rise + (cell.storey ?? 0) * storey);
	}
	/** Places a module on a free cell. Returns undefined when the
	 * cell is outside the deck or already taken. */
	mount(id: string, type: ModuleType, cell: Module['cell'], direction: Module['direction'] = 'right', config?: PartConfig) {
		if (!this.fits({ type, cell, direction, config }) || this.modules.some(m => m.id === id)) return;
		const module = new Module(id, type, this, cell, direction, config);
		this.modules.push(module);
		return module;
	}
	/** Moves a fitted module to a free cell, turned to `direction`. It keeps its id and config, so the cables plugged
	 * into it move with it. False when the cell is outside the deck or taken by another module. */
	move(id: string, cell: Module['cell'], direction: Module['direction']) {
		const module = this.modules.find(m => m.id === id);
		if (!module || !this.fits({ type: module.type, cell, direction, config: module.config }, id)) return false;
		module.cell = cell;
		module.direction = direction;
		return true;
	}
	/** Sets a fitted module's config. False when the module would no longer fit, such as a Router made longer than its free cells. */
	reconfigure(id: string, config: PartConfig | undefined) {
		const module = this.modules.find(m => m.id === id);
		if (!module || !this.fits({ type: module.type, cell: module.cell, direction: module.direction, config }, id)) return false;
		module.config = config;
		return true;
	}
	/** True when every cell of a module standing as `at` is on the deck and no module but `except` covers it. */
	fits(at: Pick<Module, 'type' | 'cell' | 'direction' | 'config'>, except?: string) {
		const { cols, rows } = this.grid;
		const taken = new Set<string>();
		for (const m of this.modules) if (m.id !== except) for (const c of moduleCells(m)) taken.add(c.col + ',' + c.row + ',' + (c.storey ?? 0));
		return moduleCells(at).every(c => c.col >= 0 && c.row >= 0 && c.col < cols && c.row < rows && !taken.has(c.col + ',' + c.row + ',' + (c.storey ?? 0)));
	}
	unmount(id: string) {
		const i = this.modules.findIndex((m) => m.id === id);
		if (i >= 0) this.modules.splice(i, 1);
		return i >= 0;
	}
	toRecord(): BuildingRecord {
		const modules = this.modules.map((m) => m.toRecord());
		return { ...super.toRecord(), ...(modules.length ? { modules } : {}) };
	}
}

const along: Record<ModuleRecord['direction'], readonly [number, number]> = { right: [1, 0], down: [0, 1], left: [-1, 0], up: [0, -1] };
/** The cells a module covers: its own, and for a Router the rest of its strip ahead of it. */
export function moduleCells(m: Pick<Module, 'type' | 'cell' | 'direction' | 'config'>): Module['cell'][] {
	const length = m.type === 'router' ? Math.max(1, Math.floor(m.config?.length ?? 1)) : 1;
	const [du, dv] = along[m.direction];
	return Array.from({ length }, (_, k) => ({ col: m.cell.col + k * du, row: m.cell.row + k * dv, ...(m.cell.storey ? { storey: m.cell.storey } : {}) }));
}

export class Module extends Placeable<ModuleDef> {
	constructor(id: string, type: ModuleType, readonly host: Platform,
		public cell: { readonly col: number; readonly row: number; readonly storey?: number },
		public direction: ModuleRecord['direction'], public config?: PartConfig) {
		super(id, type, modules[type]);
	}
	worldPosition() {
		return this.host.cellPosition(this.cell);
	}
	toRecord(): ModuleRecord {
		return { id: this.id, type: this.type, cell: this.cell, direction: this.direction, ...(this.config ? { config: this.config } : {}) };
	}
}

export class Cable extends Placeable<CableDef> {
	constructor(id: string, type: CableType, readonly from: Building, readonly to: Building, public reply?: 'block',
		public ports?: CablePorts) {
		super(id, type, cables[type]);
	}
	/** A cable sits at the midpoint of its two ends on the deck. */
	worldPosition() {
		const a = this.from.at, b = this.to.at;
		return { u: (a.u + b.u) / 2, v: (a.v + b.v) / 2, z: 0 };
	}
	toRecord(): CableRecord {
		return { id: this.id, type: this.type, from: this.from.id, to: this.to.id, ...(this.reply ? { reply: this.reply } : {}),
			...(this.ports ? { ports: this.ports } : {}) };
	}
}
