import { blueprints } from './blueprints';
import { kits, joins } from './packages';
import { fleet } from './fleet';
import { records } from './records';
import { line } from './line';
import { menuChapters } from '../../campaign/chapters';
import { path } from './path';
import type { OrderCard, Line, Receipt } from './types';

export interface Shift {
	card: OrderCard;
	rank: string;
	chapter: string;
	key: string;
	total: number;
	bonus?: boolean;
	measure(pins: readonly number[], seed?: number): Receipt;
}
const register = <T extends OrderCard>(line: Line<T>) => {
	const load = (card: T) => ({
		card,
		measure: (pins: readonly number[], seed = 7143) => line.run(card, pins, seed),
	});
	return line.cards.map((card) => {
		const other = line.extra?.get(card);
		return { ...load(card), extra: other ? load(other) : undefined };
	});
};
export const extras = new Map<Shift, Shift>();
const entries = [...register(path), ...register(fleet), ...register(records), ...register(line)];
export const syllabus = [
	{ tier: 'New Grad', title: 'Your first web server', id: 'first-server', workloads: ['first-server'] },
	...menuChapters('New Grad'),
	...menuChapters('Junior'),
];
export const shifts: Shift[] = syllabus.flatMap((c) =>
	c.workloads.flatMap((_, i) => {
		const shift = entries.find((e) => e.card.id === c.id && e.card.goal === i + 1);
		if (!shift) return [];
		const { extra, ...data } = shift;
		const base: Shift = {
			...data,
			rank: c.tier,
			chapter: c.title,
			key: c.id + '/' + (i + 1),
			total: c.workloads.length,
		};
		if (extra) extras.set(base, { ...base, ...extra, key: base.key + '/extra', bonus: true });
		return [base];
	}),
);
export const urlFor = ({ card, bonus }: Shift) =>
	'?chapter=' + card.id + '&goal=' + card.goal + (bonus ? '&extra=1' : '');

export const experiments: Shift[] = [...register(kits), ...register(joins), ...register(blueprints)].map(
	({ extra, ...data }) => {
		const { card } = data;
		const base: Shift = { ...data, rank: 'Lab', chapter: 'Rocket kits', key: card.id + '/' + card.goal, total: 4 };
		if (extra) extras.set(base, { ...base, ...extra, key: base.key + '/extra', bonus: true });
		return base;
	},
);
export const playable = [...shifts, ...experiments];
