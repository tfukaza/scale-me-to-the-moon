// The campaign card as placeables. Each pad is one Building entity with a
// stable id, its catalog type and the world position the floor registered
// for it; each wire is a Cable between two standing buildings. The camera
// registers these entities, the look reads their definitions, and
// construction asks them about collisions. A roof program sits on its
// Node.js hosts as Module entities, one cell per roof tile.
import { Floor } from '../../game/placeables/floor';
import { portsMatch } from '../../game/placeables/catalog';
import { Platform, type Building } from '../../game/placeables/entities';
import type { GridProgram } from '../../game/resources/module-grid';
import type { Foundation } from '$lib/render/workshop-camera';
import { padType } from './pad-type';
import type { Pad } from './types';

export interface CampaignWorld {
	/** Standing buildings and the cables between them. */
	readonly floor: Floor;
	/** One building per pad, in pad order, standing or not. */
	readonly buildings: readonly Building[];
	/** The pad index of each building id. */
	readonly pads: ReadonlyMap<string, number>;
}

/** Stable building ids: the catalog type, numbered from the second of a type. */
function padIds(pads: readonly Pad[]) {
	const seen = new Map<string, number>();
	return pads.map((pad) => {
		const type = padType(pad);
		const n = (seen.get(type) ?? 0) + 1;
		seen.set(type, n);
		return n === 1 ? type : type + '-' + n;
	});
}

/** Builds the world from the floor's registered foundations, in pad order.
 * Unbuilt pads stay off the floor and reserve nothing. Only pads with a
 * foundation get a building: a floor still being measured can hold fewer. */
export function campaignWorld(
	pads: readonly Pad[],
	bases: readonly Foundation[],
	{ standing = () => true, wires = [], roof }: {
		standing?: (pad: number) => boolean;
		wires?: readonly (readonly [number, number])[];
		/** The roof program and the pads that run it. */
		roof?: Pick<GridProgram, 'grid' | 'width'> & { readonly hosts: readonly number[] };
	} = {},
): CampaignWorld {
	const ids = padIds(pads);
	const floor = new Floor();
	const roofGrid = roof && { cols: roof.width, rows: roof.grid.length / roof.width };
	const buildings = pads.slice(0, bases.length).map((pad, i) => {
		const { u, v, z, tiles, depth } = bases[i];
		return Floor.building(padType(pad), { u, v, z }, ids[i], {
			role: pad.kind, size: depth === undefined ? { tiles } : { tiles, depth },
			grid: roof?.hosts.includes(i) ? roofGrid : undefined,
		});
	});
	for (const i of roof?.hosts ?? []) {
		const host = buildings[i];
		if (!(host instanceof Platform)) continue;
		for (const [cell, block] of roof!.grid.entries()) {
			if (!block) continue;
			host.mount(host.id + '/' + cell, block.kind,
				{ col: cell % roof!.width, row: Math.floor(cell / roof!.width) }, facing[block.direction]);
		}
	}
	for (const [i, building] of buildings.entries()) if (standing(i)) floor.add(building);
	for (const [i, j] of wires) {
		const a = buildings[i], b = buildings[j];
		if (!a || !b) continue;
		// A campaign wire carries traffic both ways; lay it output to input.
		if (portsMatch(a.def, b.def)) floor.connect(a.id, b.id);
		else floor.connect(b.id, a.id);
	}
	return { floor, buildings, pads: new Map(ids.map((id, i) => [id, i])) };
}

/** Module-grid directions run clockwise from the right. */
const facing = ['right', 'down', 'left', 'up'] as const;

/** The camera foundation of a pad's building: its world position and footprint. */
export function foundationOf(building: Building, pad: number): Foundation {
	const { u, v, z } = building.worldPosition();
	const size = building.size ?? building.def.footprint;
	return size.depth === undefined ? { u, v, z, pad, tiles: size.tiles } : { u, v, z, pad, tiles: size.tiles, depth: size.depth };
}
