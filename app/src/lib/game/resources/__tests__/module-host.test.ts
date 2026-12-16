import { expect, it } from 'vitest';
import { ModuleHost } from '../module-host';

it('fills a second floor only when needed and pins a handoff to its own copy', () => {
	const host = new ModuleHost(['decode', 'index', undefined], [], 2);
	expect(host.size).toBe(4);
	expect(host.reserve('decode', 0, 20)).toMatchObject({ cpu: 0, start: 0 });
	expect(host.reserve('decode', 0, 10)).toMatchObject({ cpu: 3, start: 0 });
	expect(host.reserve('decode', 2, 5)).toMatchObject({ cpu: 3, start: 10 });
	expect(host.reserve('index', 5, 25, 4)).toMatchObject({ cpu: 4, start: 5 });
	// The upper index is still idle. A local transfer waits on its own floor.
	expect(host.reserve('index', 10, 5, 4)).toMatchObject({ cpu: 4, start: 30 });
	expect(host.reserve('index', 10, 5)).toMatchObject({ cpu: 1, start: 10 });
	expect(host.reserve('index', 15, 5, 5)).toBe('unsupported');
	// Even though the lower decoder has been idle longer, the roof is free.
	expect(host.reserve('decode', 20, 5)).toMatchObject({ cpu: 0, start: 20 });
	expect(new ModuleHost([undefined], [], 2).size).toBe(0);
});

it('keeps a local handoff on its wired socket even with an idle equivalent lane', () => {
	const host = new ModuleHost(['decode', 'decode', undefined, 'index'], []);
	expect(host.reserve('decode', 0, 12, 1)).toMatchObject({ cpu: 1, start: 0 });
	expect(host.reserve('decode', 1, 4, 1)).toMatchObject({ cpu: 1, start: 12 });
	for (const target of [2, 3, 4]) expect(host.reserve('decode', 2, 4, target)).toBe('unsupported');
	expect(host.reserve('decode', 3, 5)).toMatchObject({ cpu: 0, start: 3 });
});

it('keeps dedicated lanes separate and assigns equivalent work to the first free socket', () => {
	const host = new ModuleHost(['map', undefined, 'group', 'map'], []);
	expect(host.size).toBe(3);
	expect(host.reserve('sort', 0, 12)).toBe('unsupported');
	expect(host.reserve('map', 0, 10)).toEqual({ cpu: 0, start: 0, finish: 10, interrupted: false });
	expect(host.reserve('map', 1, 4)).toEqual({ cpu: 3, start: 1, finish: 5, interrupted: false });
	expect(host.reserve('map', 2, 4)).toEqual({ cpu: 3, start: 5, finish: 9, interrupted: false });
	expect(host.reserve('group', 3, 8)).toEqual({ cpu: 2, start: 3, finish: 11, interrupted: false });
	expect(new ModuleHost<string>([undefined], []).reserve('sort', 0, 1)).toBe('offline');
});

it('truncates running and queued work at the outage boundary and opens exactly at recovery', () => {
	const host = new ModuleHost(
		[0],
		[
			{ start: 40, end: 45 },
			{ start: 10, end: 20 },
		],
	);
	expect(host.reserve(0, 0, 10)).toEqual({ cpu: 0, start: 0, finish: 10, interrupted: true });
	expect(host.reserve(0, 2, 30)).toEqual({ cpu: 0, start: 10, finish: 10, interrupted: true });
	expect(host.reserve(0, 10, 2)).toBe('offline');
	expect(host.reserve(0, 19, 2)).toBe('offline');
	expect(host.reserve(0, 20, 12)).toEqual({ cpu: 0, start: 20, finish: 32, interrupted: false });
	expect(host.reserve(0, 21, 12)).toEqual({ cpu: 0, start: 32, finish: 40, interrupted: true });
});
