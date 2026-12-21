// Where a cable plugs into a building. Every wall is divided into seats, one per tile, or one per module cell on a
// server platform. On a platform the seat is also a module's connector: a cable that brings requests in plugs into
// the Ethernet module, and a cable to storage plugs into a Query. The service and the floor painter both read this file.
import { Platform, type Building, type Cable, type Module } from './entities';
import type { CableSeat, ModuleRecord } from './defs';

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

/** The seat of a module's connector, for the modules that have one. */
export function moduleSeat(module: Module): CableSeat | undefined {
	const side = module.type === 'ethernet' ? behind[module.direction] : module.type === 'query' ? through[module.direction] : undefined;
	if (!side) return;
	return { side, cell: side[0] === 'u' ? module.cell.row : module.cell.col };
}

const ground = (m: Module) => !m.cell.storey;

/** A platform's Ethernet module, if it has one. */
export const ethernetOf = (platform: Platform) => platform.modules.find(m => m.type === 'ethernet' && ground(m));

/**
 * The module a cable plugs into at a platform end: the Ethernet module for a cable that brings requests in (`to` is the
 * platform), the Query on the cable's seat for one that leaves it, or the first Query when the cable names no seat.
 * Undefined when the end is not a platform's or no fitting module is there, and then the cable carries nothing.
 */
export function portOf(cable: Pick<Cable, 'from' | 'to' | 'seats'>, end: Building): Module | undefined {
	if (!(end instanceof Platform)) return;
	if (cable.to === end) return ethernetOf(end);
	const seat = cable.seats?.from;
	const calls = end.modules.filter(m => m.type === 'query' && ground(m));
	if (!seat) return calls[0];
	const { col, row } = seatCell(end, seat);
	return calls.find(m => m.cell.col === col && m.cell.row === row);
}

/** A cable into a trigger is an event cable: it reports what happens at the building it comes from. */
export const eventCable = (cable: Pick<Cable, 'to'>) => cable.to.def.shop?.kind === 'trigger';

/** True when both ends of a cable can carry requests: an end on a platform needs its module. An event cable plugs into a platform's frame. */
export function cableLive(cable: Pick<Cable, 'from' | 'to' | 'seats'>) {
	if (eventCable(cable)) return true;
	for (const end of [cable.from, cable.to]) if (end instanceof Platform && !portOf(cable, end)) return false;
	return true;
}
