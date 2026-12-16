import { expect, it, vi } from 'vitest';
import { campaign } from '../course';
import { kitShifts } from '../catalog';
import { Playback } from '../playback';
import { podRack } from '../pod-rack';
import { base, boot, clamp, head, support, empty, web, video, agent, sidecar, fault, upgrade } from '../pod-rack.json';

const chapter = (key: string) => kitShifts.find((s) => s.key === 'kits/' + key)!;

function rack(play: Playback, pad: number) {
	const station = play.stations[pad];
	const draw = podRack(play.receipt.fitted![pad].host!, station.worker);
	const sheet = {} as HTMLImageElement;
	const drawImage = vi.fn<(image: CanvasImageSource, ...coords: number[]) => void>();
	const c = { drawImage } as unknown as CanvasRenderingContext2D;
	return (at: number, reduced = false) => {
		play.seek(at);
		drawImage.mockClear();
		draw(c, sheet, 0, 0, at, reduced);
		return drawImage.mock.calls.map(([, ...coords]) => {
			expect(coords.slice(2, 4)).toEqual(coords.slice(6));
			expect(coords.every(Number.isInteger)).toBe(true);
			return coords.slice(0, 2).join('/');
		});
	};
}

const tile = (sprite: number[]) => sprite.slice(0, 2).join('/');

it.each([
	{ pins: [2, 0], pods: 1, blades: 3, completed: 2 },
	{ pins: [2, 2], pods: 2, blades: 6, completed: 4 },
	{ pins: [1, 3], pods: 5, blades: 5, completed: 5 },
	{ pins: [0, 4], pods: 10, blades: 0, completed: 10 },
])('shows $pods mounted Pods running $completed packages to completion', ({ pins, pods, blades, completed }) => {
	const play = new Playback(chapter('shared-machine/2'), pins);
	const frame = rack(play, 2);
	const worker = play.stations[2].worker!;
	expect(play.receipt.checks[0].value).toBe(completed);
	const queued = play.receipt.marks.filter((m) => m.stage === 'Queued');
	expect(queued.map((m) => m.key)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
	expect(frame(999).filter((s) => s === tile(boot[0]))).toHaveLength(pods + blades);
	const ready = frame(1003.99);
	expect(worker.busy).toBe(0);
	expect(ready.filter((s) => s === tile(head[0]))).toHaveLength(pods);
	expect(ready.filter((s) => s === tile(support[0]))).toHaveLength(blades);
	expect(ready.filter((s) => s === tile(empty[0]))).toHaveLength(10 - pods - blades);
	frame(1004);
	expect(worker.busy).toBe(pods);
	const busy = frame(3000);
	expect(busy.filter((s) => head.slice(1).map(tile).includes(s))).toHaveLength(pods);
	expect(busy.filter((s) => support.slice(1).map(tile).includes(s))).toHaveLength(blades);
	expect(frame(3000, true)).toEqual(frame(3200, true));
	if (completed === 10) {
		expect(frame(11004)).toEqual(ready);
		expect(worker.busy).toBe(0);
	} else {
		frame(play.receipt.duration);
		expect(worker.busy).toBe(pods);
		const held = play.receipt.marks.filter((m) => m.stage === 'Held');
		expect(held.filter((m) => m.diagnosis?.pad === 2)).toHaveLength(pods);
		expect(held.filter((m) => m.diagnosis?.pad === 0)).toHaveLength(10 - completed - pods);
	}
	expect(frame(3000)).toEqual(busy);
	expect(frame(1003)).toEqual(ready);
});

it('keeps a surviving Pod ready while the evacuated Pod starts on H2', () => {
	const level = chapter('keep-three/1');
	for (const [mode, survivors] of [[0, 0], [1, 1]]) {
		const frame = rack(new Playback(level, [1, mode, 0]), 3);
		const before = frame(5999);
		expect(frame(6000).filter((s) => web.map(tile).includes(s))).toHaveLength(survivors);
		expect(frame(6999).filter((s) => s === tile(boot[0]))).toHaveLength(2 - survivors);
		expect(frame(7000).filter((s) => web.map(tile).includes(s))).toHaveLength(2);
		expect(frame(5999)).toEqual(before);
	}
});

it('fits the third socket on a wide H2 plate throughout startup', () => {
	const frame = rack(new Playback(chapter('opening-night/1'), [3, 0, 4, 1, 1, 1]), 3);
	expect(frame(7999)).toEqual([tile(base[1]), ...Array(3).fill(tile(boot[0]))]);
	expect(frame(8000)).toEqual([tile(base[1]), ...Array(3).fill(tile(web[0]))]);
});

const cluster = (key: string, pins: number[]) =>
	new Playback(campaign.find((s) => s.key === 'kits/' + key)!, pins);
const uses = (poses: number[][]) => (s: string) => poses.map(tile).includes(s);

it('changes the actual web and renderer sockets when the five-slot host sheds an export', () => {
	const run = cluster('overnight-farm/2', [1, 1, 1, 1, 1, 1, 2]);
	const frame = rack(run, 3);
	const during = frame(3003);
	expect(during.filter(uses(web))).toHaveLength(3);
	expect(during.filter(uses(video.slice(1)))).toHaveLength(1);
	expect(during).toContain(tile(agent[0]));
	expect(during.filter(uses(clamp))).toHaveLength(0);
	expect(frame(3004)).toContain(tile(empty[0]));
	expect(frame(3004).filter(uses(video))).toHaveLength(0);
	expect(frame(5000)).toContain(tile(boot[0]));
	expect(frame(6003)).toContain(tile(video[0]));
	expect(frame(6004)).not.toContain(tile(video[0]));
	expect(frame(3003)).toEqual(during);
	const attached = rack(cluster('overnight-farm/2', [1, 1, 1, 1, 1, 1, 1]), 3);
	expect(attached(2100).filter(uses(sidecar))).toHaveLength(2);
	expect(attached(2100).filter(uses(web))).toHaveLength(2);
	expect(attached(2100).filter(uses(clamp))).toHaveLength(2);
	const roomy = rack(cluster('overnight-farm/2', [1, 1, 1, 2, 2, 1, 1]), 3);
	for (const at of [500, 2100, 3004, 2100]) expect(roomy(at).filter(uses(clamp))).toHaveLength(3);
});

it('uses the same three sockets for a failed probe and a healthy rolling replacement', () => {
	for (const [version, sprite] of [[1, fault], [0, upgrade]] as const) {
		const frame = rack(cluster('release-day/1', [1, 1, 1, version, 0, 0]), 2);
		expect(frame(5999)).toContain(tile(boot[0]));
		expect(frame(6000).filter(uses(sprite))).toHaveLength(1);
		expect(frame(5999)).toContain(tile(boot[0]));
	}
});
