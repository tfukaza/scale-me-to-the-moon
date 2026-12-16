import { expect, it } from 'vitest';
import { campaign } from '../course';
import { passes, Playback } from '../playback';
import { powerTap } from '../power-tap';
import { atOffset, WorkshopCamera } from '../workshop-camera';

const camera = new WorkshopCamera({ w: 781, h: 509 }, 2);
const site = (pad: number) => ({ u: -0.5, v: 2, z: 0, pad, tiles: 3 });
const chapter = (key: string) => campaign.find((s) => s.key === 'kits/' + key)!;
function tap(play: Playback, pad: number) {
	return powerTap(camera, site(pad), play.receipt.fitted?.[pad]?.host, play.shift.card.sockets);
}

it('registers the breaker on the front right wall independently of translated socket captions', () => {
	const shift = chapter('keep-three/2');
	const play = new Playback(shift, [2, 1, 0]);
	expect(tap(play, 1)).toBeUndefined();
	expect(tap(play, 2)).toMatchObject({ zone: 'A', index: -1, next: -1 });
	const h2 = tap(play, 3)!;
	expect(h2).toMatchObject({ zone: 'A', index: 2, next: 1 });
	const foot = camera.project(atOffset(site(3), 2, 0, 0));
	expect({ x: h2.x + 24, y: h2.y + 34 }).toEqual(foot);
	const sockets = shift.card.sockets.map((s) => ({ ...s, title: 'Supply', options: ['Left', 'Right'] }));
	expect(powerTap(camera, site(3), play.receipt.fitted![3].host, sockets)).toEqual(h2);
	expect(tap(new Playback(chapter('opening-night/1'), chapter('opening-night/1').card.start), 3)).toBeUndefined();
});

it('shows both supplies before failure and leaves only the independent one online during a zone outage', () => {
	const host = new Playback(chapter('keep-three/1'), [2, 1, 0]);
	const same = new Playback(chapter('keep-three/2'), [2, 1, 0]);
	const change = tap(same, 3)!;
	const split = new Playback(same.shift, same.pins.with(change.index, change.next));
	for (const play of [host, same, split]) {
		play.seek(4000);
		expect(tap(play, 2)?.zone).toBe('A');
		expect(tap(play, 3)?.zone).toBe(play === split ? 'B' : 'A');
		expect(play.stations[2].loss || play.stations[3].loss).toBeUndefined();
		play.seek(6200);
		expect(play.stations[2].loss?.op).toBe('off');
		expect(!!play.stations[3].loss).toBe(play === same);
		expect(play.receipt.checks.every(passes)).toBe(play !== same);
	}
	expect(tap(split, 3)).toMatchObject({ zone: 'B', index: change.index, next: 0 });
});

it('uses the same breaker when a mounted volume must remain in its original zone', () => {
	const first = chapter('recover-data/1');
	expect(tap(new Playback(first, first.card.start), 3)).toBeUndefined();
	const shift = chapter('recover-data/2');
	const remote = new Playback(shift, [1, 1]);
	const change = tap(remote, 3)!;
	expect(change).toMatchObject({ zone: 'B', index: 1, next: 0 });
	const local = new Playback(shift, remote.pins.with(change.index, change.next));
	expect(remote.receipt.checks.every(passes)).toBe(false);
	expect(local.receipt.checks.every(passes)).toBe(true);
	expect(remote.receipt.marks[remote.receipt.checks[0].focus!].diagnosis)
		.toEqual({ pad: 3, summary: 'H2 in zone B · volume in A' });
	const temporary = new Playback(shift, [0, 1]);
	expect(temporary.receipt.checks.every(passes)).toBe(false);
	expect(temporary.receipt.marks[temporary.receipt.checks[0].focus!].diagnosis).toBeUndefined();
});

it('separates a pre-outage capacity refusal from losing every powered host', () => {
	const service = (key: string, pins: number[]) => {
		const r = chapter(key).measure(pins);
		return r.marks[r.checks[0].focus!];
	};
	const busy = service('keep-three/1', [0, 1, 0]);
	expect(busy.at).toBeLessThan(6000);
	expect(busy.diagnosis).toEqual({ pad: 1, summary: '1 Pod busy · cannot meet 200 ms' });
	const out = service('keep-three/2', [2, 1, 0]);
	expect(out.at).toBe(6000);
	expect(out.diagnosis).toEqual({ pad: 3, summary: 'Zone A off · 2 hosts · 0 ready Pods' });
});
