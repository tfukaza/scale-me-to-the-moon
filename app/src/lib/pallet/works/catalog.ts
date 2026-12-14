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
	measure(pins: readonly number[], seed?: number): Receipt;
}
const register = <T extends OrderCard>(line: Line<T>) =>
	line.cards.map((card) => ({
		card,
		measure: (pins: readonly number[], seed = 7143) => line.run(card, pins, seed),
	}));
const entries = [...register(path), ...register(fleet), ...register(records), ...register(line)];
export const syllabus = [
	{ tier: 'New Grad', title: 'Your first web server', id: 'first-server', workloads: ['first-server'] },
	...menuChapters('New Grad'),
	...menuChapters('Junior'),
];
export const shifts: Shift[] = syllabus.flatMap((c) =>
	c.workloads.flatMap((_, i) => {
		const shift = entries.find((e) => e.card.id === c.id && e.card.goal === i + 1);
		return shift
			? [{ ...shift, rank: c.tier, chapter: c.title, key: c.id + '/' + (i + 1), total: c.workloads.length }]
			: [];
	}),
);
export const urlFor = ({ card }: Shift) => '?chapter=' + card.id + '&goal=' + card.goal;
