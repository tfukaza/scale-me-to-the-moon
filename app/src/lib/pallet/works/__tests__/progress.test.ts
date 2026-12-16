import { expect, it } from 'vitest';
import { extras, gradKits, juniorKits } from '../catalog';
import { campaign } from '../course';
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

it('keeps old foundation offsets and places only a leased host on the new pad', () => {
	const video = campaign.find((s) => s.key === 'kits/video-site/5')!;
	const saves = store();
	const fixed = { x: 0, y: 0 };
	const layout = [fixed, fixed, fixed, { x: -1, y: -1 }, fixed, { x: 2, y: 0 }];
	for (const speed of [0, 1, 2, 3]) {
		const pins = video.card.start.with(2, speed);
		record(saves, video, pins, [video.key], [video], false, layout);
		const restored = resume(saves, [video]);
		expect(restored.completed).toContain(video.key);
		expect(restored.builds.get(video.key)).toEqual(pins);
		expect(restored.layouts.get(video.key)).toEqual([...layout, speed ? fixed : null]);
	}
});

it('migrates a saved Clone switch and direct filter together, preserving later custom wiring', () => {
	const landing = juniorKits.find((s) => s.key === 'kits/celebrity/2')!;
	const first = juniorKits.find((s) => s.key === 'kits/celebrity/1')!;
	const boards = [first, landing, extras.get(landing)!];
	const saves = store();
	for (const board of boards) {
		const pins = board.card.start.slice(0, 6);
		record(saves, board, pins, [], boards);
		const migrated = resume(saves, boards).builds.get(board.key)!;
		expect(migrated).toEqual([...pins, 0, 0, 0]);
		expect(board.measure(migrated)).toEqual(board.measure(pins));
		for (const lead of [1, 2]) {
			const rewired = [2, 2, 2, 0, 1, 1, 2, lead, 0];
			record(saves, board, rewired, [], boards);
			expect(resume(saves, boards).builds.get(board.key)).toEqual(rewired);
		}
		for (const invalid of [
			[...pins, 0],
			[...pins, 0, 0],
			[...pins, 3, 0, 0],
			[...pins, 0, 0, 3],
		]) {
			record(saves, board, invalid, [], boards);
			expect(resume(saves, boards).builds.has(board.key)).toBe(false);
		}
	}
});

it('restores the fixed Filter and Router of earlier stamp-based saves only as a complete pair', () => {
	const board = gradKits.find((s) => s.key === 'kits/sharding/1')!;
	const saves = store();
	const old = [1, 5, 5];
	record(saves, board, old, [board.key], gradKits);
	const upgraded = resume(saves, gradKits);
	expect(upgraded.builds.get(board.key)).toEqual([...old, 1, 1, 1]);
	expect(upgraded.completed).toContain(board.key);
	expect(board.measure(upgraded.builds.get(board.key)!)).toEqual(board.measure(old));
	// Existing six-pin layouts keep their exact parts and leads. A load
	// never silently repairs a swapped platform with its old lead in place.
	for (const hardware of [
		[1, 1, 0],
		[1, 0, 0],
		[0, 1, 1],
		[1, 1, 1],
		[2, 2, 1],
		[2, 2, 2],
	]) {
		const changed = [...old, ...hardware];
		record(saves, board, changed, [], gradKits);
		const { builds, completed } = resume(saves, gradKits);
		expect(builds.get(board.key)).toEqual(changed);
		expect(completed).toContain(board.key);
	}
	for (const incomplete of [
		[...old, 1],
		[...old, 1, 1],
		[1, 16, 0],
		[...old, 3, 1, 1],
		[...old, 1, 1, 3],
	]) {
		record(saves, board, incomplete, [], gradKits);
		expect(resume(saves, gradKits).builds.has(board.key)).toBe(false);
	}
});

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

it('restores fixed-return platforms and saves their new leads without losing progress', () => {
	const lab = extras.get(gradKits.find((s) => s.key === 'kits/night/1')!)!;
	const boards = [a, lab];
	const old = [1, 2, 2, 0, 1, 2];
	const saves = store();
	saves.setItem(
		'moon-rocket-campaign-v1',
		JSON.stringify({
			last: lab.key,
			completed: [a.key, lab.key],
			builds: { [lab.key]: old },
		}),
	);
	const pins = resume(saves, boards).builds.get(lab.key)!;
	expect(pins).toEqual([...old, 0, 0, 0, 0, 0, 0]);
	expect(lab.measure(pins)).toEqual(lab.measure(old));
	const rewired = [...old, 1, 0, 0, 2];
	record(saves, lab, rewired, [], boards);
	const saved = resume(saves, boards);
	expect(saved.completed).toEqual([a.key, lab.key]);
	expect(saved.builds.get(lab.key)).toEqual([...rewired, 0, 0]);
	const scaled = [...rewired, 1, 0];
	record(saves, lab, scaled, [], boards);
	expect(resume(saves, boards).builds.get(lab.key)).toEqual(scaled);
	for (const malformed of [
		[9, ...old.slice(1)],
		[...old, 2],
		[...old, 0, 0, 0, -1],
		[...rewired, 1],
		[...rewired, 0, 2],
	]) {
		record(saves, lab, malformed, [], boards);
		expect(resume(saves, boards).builds.has(lab.key)).toBe(false);
	}
});
