import { crew } from './pilots';
import type { ValueOrder } from '$lib/pallet/works/keyed-values';

export const stamps = [
	{ field: 'owner', title: 'Owner' },
	{ field: 'rocket', title: 'Rocket name' },
] as const;
export type Field = (typeof stamps)[number]['field'];
export { pipeColors as colors } from '$lib/pallet/works/blueprint-catalog';

export const pilots: Readonly<Record<string, string>> = Object.fromEntries(crew.map(p => [p.id, p.name]));
const moth = { clientId: 'p1', fields: { owner: pilots.p1, rocket: 'Moth' } };
const neighbor = { clientId: 'p2', fields: { owner: pilots.p2, rocket: 'Moth' } };
const kite = { clientId: 'p1', fields: { owner: pilots.p1, rocket: 'Kite' } };

// Each pilot remembers confirmed saves. Print requests carry no color.
export const orders: readonly ValueOrder<Field>[] = [
	{ at: 0, ...moth, save: 0 },
	{ at: 100, ...moth },
	{ at: 200, ...neighbor, save: 1 },
	{ at: 300, ...moth },
	{ at: 400, ...neighbor },
	{ at: 500, ...kite, save: 2 },
	{ at: 600, ...moth },
	{ at: 700, ...kite },
	{ at: 800, ...moth, save: 1 },
	{ at: 900, ...moth },
	{ at: 1000, ...neighbor },
	{ at: 1100, ...kite },
];
