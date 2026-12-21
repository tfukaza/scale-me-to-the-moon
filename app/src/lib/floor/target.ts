// One target, one highlight. Whatever the pointer does on the floor (hover, click, pick up, remove) it does to a
// target, found by `targetAt` alone. What the floor shows of it is a highlight: a target and a tone, drawn as the
// same glow on a module, a building and a cable.
import { Platform, type Building, type Cable, type Module } from '../game/placeables/entities';
import { platformDeck } from '../game/placeables/catalog';
import type { Board } from '../game/service/topology';
import type { Floor } from '../game/placeables/floor';
import type { Point } from '../game/polyline';
import { cellAt, moduleOn } from './deck/platform-modules';
import { buildingAt, cableAt, liveCamera } from './paint';

/** Something on the floor the pointer can act on. */
export type FloorTarget =
	| { readonly kind: 'module'; readonly platform: Platform; readonly module: Module }
	| { readonly kind: 'building'; readonly building: Building }
	| { readonly kind: 'cable'; readonly cable: Cable };
export type TargetKind = FloorTarget['kind'];

/**
 * How a target shows. `hover`: the pointer is over something the tool acts on. `selected`: its window is open, or it
 * is the first end of a cable being laid. `remove`: a click, or a right-click, would remove it.
 */
export type Tone = 'hover' | 'selected' | 'remove';
export interface Highlight { readonly target: FloorTarget; readonly tone: Tone }

/**
 * What is under view point `view`, among the kinds a tool `wants`. A building stands in front of a cable. On a server
 * platform, the module standing on the cell under the pointer (any of its cells) comes before the platform itself.
 */
export function targetAt(floor: Floor, view: Point, wants: readonly TargetKind[], board?: Board): FloorTarget | undefined {
	const building = buildingAt(floor, view, 0, undefined, board);
	if (building) {
		if (building instanceof Platform && wants.includes('module')) {
			const cell = cellAt(building, liveCamera.onPlane(view, platformDeck.rise));
			const module = cell && moduleOn(building, cell.index);
			if (module) return { kind: 'module', platform: building, module };
		}
		return wants.includes('building') ? { kind: 'building', building } : undefined;
	}
	if (!wants.includes('cable')) return;
	const id = cableAt(floor, view), cable = id === undefined ? undefined : floor.cables().find(c => c.id === id);
	return cable && { kind: 'cable', cable };
}

/** The id of what a target is, unique among targets of its kind. */
export const targetId = (target: FloorTarget) => target.kind === 'module' ? target.platform.id + '/' + target.module.id : target.kind === 'building' ? target.building.id : target.cable.id;

/** True when both are the same thing on the floor, or both are nothing. */
export const sameTarget = (a: FloorTarget | undefined, b: FloorTarget | undefined) =>
	a === b || (!!a && !!b && a.kind === b.kind && targetId(a) === targetId(b));
