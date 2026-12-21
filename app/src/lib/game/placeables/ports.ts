// Where a cable plugs into a building. On a server platform a cable plugs into a module: one that brings requests in
// into the Ethernet module, one that takes them out into a Query. The cable names that module by id, so moving the module
// moves the plug. Every other building takes a cable on whichever wall faces its other end. The service and the floor
// painter both read this file.
import { Platform, type Building, type Cable, type Module } from './entities';
import type { CablePorts, ModuleRecord } from './defs';

/** A wall of a building and the cell along it, counted from the low end: where a fiber is drawn plugging in. It only
 * says where the fiber is drawn, never what the service does. */
export interface CableSeat {
	readonly side: 'u-' | 'u+' | 'v-' | 'v+';
	readonly cell: number;
	/** How far past the wall, in tiles, the jack stands: at the tip of a connector housing. */
	readonly reach?: number;
}
/** How far an Ethernet module's or a Query's connector housing reaches past the deck's wall, in tiles. The art
 * (`connectorHousing` in tools/art/lunar/module-grid.js) is modeled to the same length. */
export const connectorOverhang = 0.4;
type Side = CableSeat['side'];
/** The wall a module's connector faces through, by the way the module faces. An Ethernet module faces into the platform, so its
 * connector is on the wall behind it; a Query faces out through its own wall. */
const behind: Record<ModuleRecord['direction'], Side> = { right: 'u-', down: 'v-', left: 'u+', up: 'v+' };
const through: Record<ModuleRecord['direction'], Side> = { right: 'u+', down: 'v+', left: 'u-', up: 'v-' };

/** The edge cell of a platform behind a seat, and the way an Ethernet module there faces into the platform. */
export function seatCell(platform: Platform, seat: CableSeat) {
	const { cols, rows } = platform.grid;
	const cell = Math.max(0, seat.cell);
	switch (seat.side) {
		case 'u-': return { col: 0, row: Math.min(cell, rows - 1), inward: 'right' as const };
		case 'u+': return { col: cols - 1, row: Math.min(cell, rows - 1), inward: 'left' as const };
		case 'v-': return { col: Math.min(cell, cols - 1), row: 0, inward: 'down' as const };
		case 'v+': return { col: Math.min(cell, cols - 1), row: rows - 1, inward: 'up' as const };
	}
}

/** The seat of a module's connector, for the modules that have one: Ethernet and Query. */
export function moduleSeat(module: Pick<Module, 'type' | 'cell' | 'direction'>): CableSeat | undefined {
	const side = module.type === 'ethernet' ? behind[module.direction] : module.type === 'query' ? through[module.direction] : undefined;
	if (!side) return;
	return { side, cell: side[0] === 'u' ? module.cell.row : module.cell.col, reach: connectorOverhang };
}

const ground = (m: Module) => !m.cell.storey;

/** The type of module a cable plugs into at a platform end: an Ethernet module where requests come in, a Query where they leave. */
export const connectorType = (incoming: boolean) => incoming ? 'ethernet' : 'query';

/**
 * The module a cable plugs into at a platform end: the one its `ports` name, when that module is still a connector of
 * the right kind there. Undefined at any other building, and on a platform whose module is gone, when the cable
 * carries nothing.
 */
export function portOf(cable: Pick<Cable, 'from' | 'to' | 'ports'>, end: Building): Module | undefined {
	if (!(end instanceof Platform)) return;
	const incoming = cable.to === end;
	const id = incoming ? cable.ports?.to : cable.ports?.from;
	return id === undefined ? undefined : end.modules.find(m => m.id === id && m.type === connectorType(incoming) && ground(m));
}

/**
 * The ports a cable from `from` to `to` takes: those asked for, and at a platform end that names none, its Ethernet
 * module (requests coming in) or its first Query (going out). A string says why it cannot be plugged in: a platform
 * end with no connector of its kind. An event cable plugs into a platform's frame and needs none.
 */
export function plug(from: Building, to: Building, asked: CablePorts = {}): CablePorts | string {
	if (eventCable({ to })) return {};
	const ports: { from?: string; to?: string } = {};
	for (const [end, incoming] of [[from, false], [to, true]] as const) {
		if (!(end instanceof Platform)) continue;
		const type = connectorType(incoming);
		const named = incoming ? asked.to : asked.from;
		const module = named === undefined ? end.modules.find(m => m.type === type && ground(m))
			: end.modules.find(m => m.id === named && m.type === type && ground(m));
		if (!module) return incoming ? 'Fit an Ethernet module on the platform\'s edge first.' : 'Fit a Query module on the platform\'s edge first.';
		if (incoming) ports.to = module.id; else ports.from = module.id;
	}
	return ports;
}

/** The cables among `cables` that plug into module `module` of `platform`. */
export function pluggedInto(platform: Platform, module: string, cables: readonly Cable[]) {
	return cables.filter(c => (c.from === platform && c.ports?.from === module) || (c.to === platform && c.ports?.to === module));
}

/** A cable into a trigger is an event cable: it reports what happens at the building it comes from. */
export const eventCable = (cable: Pick<Cable, 'to'>) => cable.to.def.shop?.kind === 'trigger';

/** True when both ends of a cable can carry requests: an end on a platform needs its module. An event cable plugs into a platform's frame. */
export function cableLive(cable: Pick<Cable, 'from' | 'to' | 'ports'>) {
	if (eventCable(cable)) return true;
	for (const end of [cable.from, cable.to]) if (end instanceof Platform && !portOf(cable, end)) return false;
	return true;
}
