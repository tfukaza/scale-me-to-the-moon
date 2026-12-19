import type { Block, Grid, Stop } from '$lib/game/resources/module-grid';
import { measureGrid } from '$lib/pallet/works/grid-reads';
import { colors, pilots } from '../orders';

export { roofWidth as width } from '$lib/game/resources/node-program';
import { roofGrid, roofWidth as width, belt } from '$lib/game/resources/node-program';
export const limit = { source: 'postgres', reads: 2 };
export const tickets = [
	{ client: 'p1', rocket: 'Moth', expected: colors[0] },
	{ client: 'p2', rocket: 'Moth', expected: colors[1] },
	{ client: 'p1', rocket: 'Finch', expected: undefined },
].map(ticket => ({ ...ticket, name: pilots[ticket.client], key: JSON.stringify([ticket.client, ticket.rocket]) }));
const cached = { key: tickets[0].key, value: colors[0] };
const sources = [
	{ id: 'redis', unitMs: 2, rows: [cached] },
	{ id: 'postgres', unitMs: 7, rows: [cached, { key: tickets[1].key, value: colors[1] }] },
];

export const patterns = [undefined, ...colors];
const arrivals = [0, 17, 44];
const rush = tickets.map((ticket, i) => ({ ...ticket, at: arrivals[i] }));

export function measure(grid: Grid, together = false) {
	return measureGrid(grid, width, sources, together ? rush : tickets, limit, 7143);
}

const intake: Block = { kind: 'in', direction: 0 };
const reply: Block = { kind: 'reply', direction: 0 };
const noRecord: Block = { kind: 'empty', direction: 0 };
export const stock: { label: string; block: Block | null; tip: string }[] = [
	{ label: 'Intake', block: intake, tip: 'Starts each request. Fit one intake on the rim.' },
	{ label: 'Call', block: { kind: 'read', direction: 3 }, tip: 'Fit three free edge tiles, then tap a destination.' },
	{ label: 'Belt', block: { kind: 'turn', direction: 0 }, tip: 'Pass the pallet along the arrow.' },
	{ label: 'Reply', block: reply, tip: 'Send the pipe on this pallet to the pilot.' },
	{ label: 'No record', block: noRecord, tip: 'Tell the pilot there is no saved pipe.' },
	{ label: 'Filter', block: { kind: 'filter', direction: 0 }, tip: 'Sort by pipe color or test whether the pallet holds any pipe.' },
	{ label: 'Remove', block: null, tip: 'Tap a module to lift it off the deck.' },
];
export const initial: Grid = roofGrid({
	0: { kind: 'read', source: 'redis', direction: 3 },
	4: { ...intake, direction: 3 }, 5: reply, 6: belt(0),
	7: { kind: 'read', source: 'postgres', direction: 0 }, 10: noRecord, 14: noRecord,
});
export const fault: Record<Stop, string> = {
	'packet-loss': 'The packet was lost on the fiber.',
	schema: 'Call received a package of the wrong type.',
	'no-input': 'Fit an intake to receive tickets.',
	'multiple-inputs': 'Choose a single intake.',
	'unwired': 'Open exit. Place a module against the arrow.',
	'backwards': 'Wrong side. Rotate the inlet toward the incoming belt.',
	'no-source': 'Choose a building for the Call.',
	'cycle': 'Loop stopped. This pallet came back to the same module.',
	'already-saved': 'Already saved. Send the receipt to Reply.',
	'no-value': 'The reply tray has no pipe to send.',
};
