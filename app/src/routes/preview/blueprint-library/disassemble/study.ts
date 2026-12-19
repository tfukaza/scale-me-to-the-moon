import type { Part } from '$lib/game/resources/assembly';
import { blueprintCatalog, blueprintTypes } from '$lib/pallet/works/blueprint-catalog';
import { replaceAssembly } from '$lib/pallet/works/assembly-save';

const basic = {
	tank: { kind: 'tank', variant: 'Standard' },
	nozzle: { kind: 'nozzle', variant: 'Reinforced' },
	pipe: { kind: 'pipe', variant: 'Purple × 1' },
	chamberA: { kind: 'chamber', variant: 'Standard' },
};
const engine = (slots: Record<string, Part>): Part => ({ kind: 'engine', slots });
const old = engine(basic);
const replacement = { ...basic, pipe: { kind: 'pipe', variant: 'Green × 2' } };
const valve = { kind: 'valve', variant: 'Orange × 3' };
const twin = engine({ ...replacement, chamberB: { kind: 'chamber', variant: 'Reinforced' }, valve });
const body = { kind: 'body', variant: 'Standard' };
const rocket = (engine: Part): Part => ({
	kind: 'rocket', slots: { cone: { kind: 'cone', variant: 'Reinforced' }, body, engine },
});
const save = { address: 'E7', kind: 'engine', previous: old };
export const tickets = [
	{ ...save, title: 'Single', payload: engine(replacement) },
	{ ...save, title: 'Twin', payload: twin },
	{ ...save, title: 'Fuselage', payload: body },
	{ ...save, title: 'Wrong pipe', payload: engine({ ...replacement, pipe: valve }) },
	{ title: 'Full ship', address: 'Moth', kind: 'rocket', previous: rocket(old), payload: rocket(twin) },
];
export type Socket = 'engine' | 'rocket';

export function trySave(ticket: (typeof tickets)[number], accepts: Socket, extra: readonly string[]) {
	const sockets = blueprintTypes[accepts];
	const columns = new Set(sockets.filter(s => !('optional' in s) || extra.includes(s.name)).map(s => s.name));
	const result = replaceAssembly(blueprintCatalog, ticket, accepts, columns);
	const rack = sockets.map(s => ({
		name: s.name, kind: s.kind, optional: 'optional' in s, fitted: columns.has(s.name),
		value: result.outputs.find(out => out.name === s.name)?.part,
	}));
	const read = blueprintCatalog.disassemble(ticket.kind, result.rebuilt);
	if (!read.ok) throw new Error('Rebuilt value failed validation');
	return { ...result, rack, stored: read.outputs };
}
