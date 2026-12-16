import { describe, expect, it } from 'vitest';
import { campaign } from '../course';
import { extras, cronLab } from '../catalog';
import { lessons, type Bench } from '../tutorial';
import { hasCampaign, record, resume } from '../progress';
import { passes } from '../playback';

const initial: Bench = {
	pins: [],
	selected: -1,
	slot: -1,
	lead: -1,
	ran: false,
	attempted: false,
	traced: false,
	inspected: false,
};

describe('guided workshop', () => {
	it('borrows each working board and the original simulation without extra campaign credit', () => {
		const boards = [...campaign, ...extras.values(), ...cronLab];
		expect(new Set(lessons.map((l) => l.key)).size).toBe(lessons.length);
		for (const lesson of lessons) {
			const original = boards.find((b) => b.key === lesson.key);
			expect(lesson.card).toBe(original?.card);
			expect(lesson.measure).toBe(original?.measure);
			expect(lesson.measure(lesson.card.start).checks.every(passes), lesson.topic).toBe(false);
			expect(lesson.guide({ ...initial, pins: lesson.card.start }).target, lesson.topic).toBeTruthy();
		}
	});
	it('takes the player from a real empty Echo through the receipt back to the reader', () => {
		const [first] = lessons;
		const pins = [1, 1, 1, 0, 1];
		const result = first.measure(pins);
		expect(result.checks[0].value).toBe(1);
		const failed = { ...initial, pins, ran: true };
		expect(first.guide(failed).target).toBe('[data-trace]');
		expect(first.guide({ ...failed, traced: true }).target).toBe('.ticket .inspect');
		expect(first.guide({ ...failed, inspected: true }).target).toContain('Clone');
		expect(first.guide({ ...failed, inspected: true, selection: 'Clone' }).target).toContain('data-tile="1"');
		expect(first.guide({ ...failed, pins: [1, 1, 1, 1, 0] }).target).toBe('[data-reply]');
		expect(first.measure([1, 1, 1, 1, 1]).checks.every(passes)).toBe(true);
	});
	it('keeps a real campaign and tutorial on the same board entirely independent', () => {
		const data = new Map<string, string>();
		const storage = {
			getItem: (key: string) => data.get(key) ?? null,
			setItem: (key: string, value: string) => {
				data.set(key, value);
			},
		};
		const [first] = lessons;
		const clear = [1, 1, 1, 1, 1];
		record(storage, first, clear, [first.key], lessons, true);
		expect(hasCampaign(storage)).toBe(false);
		expect(resume(storage, campaign).completed).toEqual([]);
		record(storage, campaign[0], campaign[0].card.start, [], campaign);
		const saved = resume(storage, lessons, true);
		expect(saved.builds.get(first.key)).toEqual(clear);
		expect(saved.completed).toEqual([first.key]);
		expect(resume(storage, campaign).builds.get(first.key)).toEqual(campaign[0].card.start);
	});

	it('moves the late pickup earlier when the right ratio still misses a deadline', () => {
		const broker = lessons.find((lesson) => lesson.card.id === 'dispatch')!;
		for (const pins of [
			[0, 1, 1],
			[1, 0, 1],
			[1, 1, 1],
		]) {
			expect(broker.measure(pins).checks.every(passes)).toBe(false);
			expect(broker.guide({ ...initial, ran: true, pins }).target).toBe('[data-turn="2"]');
		}
		expect(broker.measure([1, 1, 0]).checks.every(passes)).toBe(true);
	});

	it.each([
		['morning-edition', [0, 1, 0], '[data-connector="0"]'],
		['morning-edition', [1, 0, 0], '[data-pad="1"]'],
		['edge-cdn', [0, 1, 0], '[data-connector="0"]'],
		['edge-cdn', [1, 1, 1], '[data-pad="2"]'],
		['receipts', [1, 2, 0, 1, 0], '[data-pad="2"]'],
		['receipts', [1, 2, 2, 1, 0], '[data-pad="2"]'],
		['receipts', [1, 2, 1, 0, 0], '[data-pad="1"]'],
		['indexes', [1, 1, 0], '[data-pad="1"]'],
		['overnight-farm', [1, 1, 1, 2, 2, 0, 0], '[data-pad="3"]'],
		['capacity-plan', [2, 0, 3, 3, 0, 0, 0], '[data-pad="2"]'],
		['capacity-plan', [2, 1, 3, 3, 0, 0, 0], '[data-pad="2"]'],
	] as const)('offers an edit after an unexpected failure in %s with %j', (id, pins, target) => {
		const lesson = lessons.find((l) => l.card.id === id)!;
		expect(lesson.measure(pins).checks.every(passes)).toBe(false);
		expect(lesson.guide({ ...initial, pins, ran: true, attempted: true }).target).toBe(target);
	});
});
