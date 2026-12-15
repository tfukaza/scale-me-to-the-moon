import { expect, it } from 'vitest';
import { gradKits } from '../catalog';
import { hasCampaign, record, resume } from '../progress';

function store() {
	const entries = new Map<string, string>();
	return {
		getItem: (key: string) => entries.get(key) ?? null,
		setItem: (key: string, value: string) => {
			entries.set(key, value);
		},
		clear: () => entries.clear(),
		key: (i: number) => [...entries.keys()][i] ?? null,
		removeItem: (key: string) => {
			entries.delete(key);
		},
		get length() {
			return entries.size;
		},
	};
}
const [a, b] = gradKits;

it('resumes a draft without changing old progress and keeps wins from multiple tabs', () => {
	const saves = store();
	saves.setItem('moon-last-workshop', 'campaign');
	expect(hasCampaign(saves)).toBe(false);
	record(saves, a, [1, 1, 1, 1, 1], [a.key], gradKits);
	record(saves, b, b.card.start, [], gradKits);
	const state = resume(saves, gradKits);
	expect(state.last).toBe(b.key);
	expect(state.completed).toEqual([a.key]);
	expect(state.builds.get(a.key)).toEqual([1, 1, 1, 1, 1]);
	expect(state.builds.get(b.key)).toEqual(b.card.start);
	expect(saves.getItem('moon-last-workshop')).toBe('campaign');
	expect(hasCampaign(saves)).toBe(true);
});

it('bounds saved pins by socket and ignores obsolete goals, broken JSON and blocked reads', () => {
	const data = {
		last: 'gone',
		completed: ['gone', a.key, a.key],
		builds: { [a.key]: [1, 1, 1, 1, 2], [b.key]: ['0', 1] },
	};
	const state = resume({ getItem: () => JSON.stringify(data) }, gradKits);
	expect(state.completed).toEqual([a.key]);
	expect(state.last).toBe(a.key);
	expect(state.builds.size).toBe(0);
	expect(resume({ getItem: () => '{' }, gradKits).completed).toEqual([]);
	expect(
		hasCampaign({
			getItem: () => {
				throw new Error('Storage unavailable');
			},
		}),
	).toBe(false);
});
