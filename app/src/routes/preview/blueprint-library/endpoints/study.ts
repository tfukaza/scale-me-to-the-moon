import { measureLinkedValues } from '$lib/pallet/works/linked-values';
import type { blueprintTypes } from '$lib/pallet/works/blueprint-catalog';
import { pilots } from '../orders';
import { RowStore } from '$lib/game/resources/rows';
import { keyOf } from '$lib/game/resources/package-store';
import { crew } from '../pilots';

// A frozen workshop sample. These are saved schematics, independent of the
// physical keys and of the projections the player installs.
type Variant = (typeof blueprintTypes.tank.variants)[number];
type Engine = { tank: Variant; nozzle: Variant; pipe: number; chamberA: Variant };
type Schematic = { owner: string; name: string; cone: Variant; body: Variant; engine: Engine };
const [rae, bo] = crew;
const moth: Schematic = {
	owner: rae.id, name: 'Moth', cone: 'Reinforced', body: 'Standard',
	engine: { tank: 'Standard', nozzle: 'Reinforced', pipe: 0, chamberA: 'Standard' },
};
const kite: Schematic = {
	owner: rae.id, name: 'Kite', cone: 'Standard', body: 'Reinforced',
	engine: { tank: 'Reinforced', nozzle: 'Standard', pipe: 2, chamberA: 'Standard' },
};
const neighbor: Schematic = {
	owner: bo.id, name: 'Moth', cone: 'Standard', body: 'Standard',
	engine: { tank: 'Standard', nozzle: 'Standard', pipe: 1, chamberA: 'Reinforced' },
};
const address = keyOf<Schematic>(['owner', 'name']);
type Plan = Omit<Schematic, 'engine'> & { key: string; engine_id: string };
const plans = RowStore.keyed<Plan>('key', undefined, 1);
const engines = RowStore.keyed<Engine & { id: string; owner: string }>('id', undefined, 1);
for (const [id, saved] of [['E7', moth], ['E8', kite], ['E9', neighbor]] as const) {
	const { engine, ...plan } = saved;
	plans.seed({ ...plan, key: address(saved), engine_id: id });
	engines.seed({ id, owner: saved.owner, ...engine });
}

export const slots = ['cone', 'body', 'engine'] as const;
type Slot = (typeof slots)[number];
const projection = {
	cone: { root: ['cone'], related: [] },
	body: { root: ['body'], related: [] },
	engine: { root: [], related: ['tank', 'nozzle', 'pipe', 'chamberA'] },
} as const;
function order(saved: Schematic, parts: readonly Slot[]) {
	const { owner, name, engine, cone, body } = saved;
	return {
		request: { owner: pilots[owner], name, parts },
		lookup: { field: 'key' as const, value: address(saved) },
		expected: { root: { cone, body }, related: engine },
	};
}
const orders = [
	order(moth, ['engine']), order(neighbor, ['cone']), order(kite, ['body']),
	order(moth, slots), order(moth, ['cone']), order(kite, ['body', 'engine']),
];
export const allowance = 9;
export interface Installation {
	join: boolean;
	filter: boolean;
	left: 'owner' | 'engine_id';
	right: 'owner' | 'id';
}

export function measure(installation: Installation) {
	const trial = measureLinkedValues(plans, engines, projection, orders, installation.join ? installation : undefined);
	return { ...trial, passed: trial.correct === orders.length && trial.reads <= allowance };
}
