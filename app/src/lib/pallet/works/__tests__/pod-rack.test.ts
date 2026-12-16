import { expect, it, vi } from 'vitest';
import { campaign } from '../course';
import { kitShifts } from '../catalog';
import { Playback } from '../playback';
import { podRack, rackMounts } from '../pod-rack';
import { cartonFrame, prepareCargo } from '../../cargo';
import type { Fitted, Mark } from '../types';
import { WorkerTrace } from '../worker-trace';
import { shuttle } from '../pod-rack.json';
import { base, boot, bootSupport, clamp, head, support, empty, web, video, agent, sidecar, fault, upgrade } from '../pod-rack.json';

const chapter = (key: string) => kitShifts.find((s) => s.key === 'kits/' + key)!;

function rack(play: Playback, pad: number, fillRect: CanvasRenderingContext2D['fillRect'] = () => {}) {
	const station = play.stations[pad];
	const draw = podRack(play.receipt.fitted![pad].host!, station.worker);
	const sheet = {} as HTMLImageElement;
	const drawImage = vi.fn<(image: CanvasImageSource, ...coords: number[]) => void>();
	const c = { drawImage, fillRect, save() {}, beginPath() {}, rect() {}, clip() {}, restore() {} } as unknown as CanvasRenderingContext2D;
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
	{ pins: [4, 1], groups: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1] },
	{ pins: [2, 1], groups: [1, 1, 1, 1, 2, 2, 2, 2, 0, 0] },
	{ pins: [0, 4], groups: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] },
])('encloses exactly the admitted slots of each Pod in Ten launches ($pins)', ({ pins, groups }) => {
	const play = new Playback(chapter('shared-machine/2'), pins);
	// Flood from each blade center through the projected nickel lines.
	// Outside the rack is group zero, including any unoccupied slots.
	const width = 128;
	const pixels = new Int16Array(width * 128);
	const index = (x: number, y: number) => (y + 112) * width + x + 64;
	const frame = rack(play, 2, (x, y, w, h) => {
		if (h === 1) pixels.fill(-1, index(x, y), index(x + w, y));
	});
	const centers = [
		[-12, -21], [0, -14], [12, -7], [24, 0], [36, 7],
		[12, 21], [0, 14], [-12, 7], [-24, 0], [-36, -7],
	];
	for (const at of [0, 1002, 3000, 999]) {
		pixels.fill(0);
		frame(at);
		let next = 0;
		function region(start: number) {
			if (pixels[start]) return pixels[start] - 1;
			const stack = [start];
			pixels[start] = ++next;
			while (stack.length) {
				const i = stack.pop()!;
				for (const j of [i - 1, i + 1, i - width, i + width]) {
					if (pixels[j] === 0) {
						pixels[j] = next;
						stack.push(j);
					}
				}
			}
			return next - 1;
		}
		region(0);
		const height = at < 1000 ? 73 : 76;
		expect(centers.map(([x, y]) => region(index(x, y - height)))).toEqual(groups);
	}
});

it('hands off the tracked revision through the assigned socket and two wells, including rewind', () => {
	const pod = { id: 12, slot: 4, offset: 1, units: 1, ready: true };
	const host: NonNullable<Fitted['host']> = {
		capacity: 2, placements: [{ at: 0, pods: [pod] }], busy: [[2, 8, 4]],
	};
	const job: Mark = { at: 20, until: 120, pad: 2, op: 'work', workerSlot: 4, key: 7, stockKey: 2, version: 3, text: '' };
	const worker = new WorkerTrace(2, [job]);
	const paint = podRack(host, worker);
	const caseArt = {} as HTMLImageElement, rackArt = {} as HTMLImageElement;
	prepareCargo(caseArt);
	const drawImage = vi.fn<(image: CanvasImageSource, ...coords: number[]) => void>();
	const c = { drawImage, fillRect() {}, save() {}, beginPath() {}, rect() {}, clip() {}, restore() {} } as unknown as CanvasRenderingContext2D;
	function frame(at: number, waiting: Mark[] = []) {
		worker.seek(at);
		drawImage.mockClear();
		paint(c, rackArt, 0, 0, at, false, waiting);
		return drawImage.mock.calls;
	}
	const cases = (at: number, waiting?: Mark[]) => frame(at, waiting).filter(([art]) => art === caseArt);
	const booting: Mark = { at: 0, pad: 2, op: 'wait', key: 0, text: 'Host starting' };
	expect(cases(0, [booting])).toHaveLength(0);
	expect(cases(5)).toHaveLength(0);
	expect(frame(5).slice(-2).map(([, u, v]) => [u, v])).toEqual(shuttle.map(s => s.slice(0, 2)));
	expect(cases(19, [{ ...job, op: 'wait', stage: 'Queued' }])[0][5]).toBe(-24 - 22);
	expect(cases(19, [{ ...job, op: 'wait', waitingFor: 'read' }]).map(([, u, v]) => [u, v]))
		.toEqual([[2 * 44, 260]]);
	expect(cases(26)[0][5]).toBe(-24 - 22);
	const moving = frame(70);
	expect(moving.slice(-3).map(([art]) => art === caseArt)).toEqual([false, true, false]);
	expect(cases(70)[0].slice(1, 6)).toEqual([5 * 44, 224, 44, 36, 12 - 22]);
	expect(cases(114)[0][5]).toBe(24 - 22);
	expect(cases(120)).toHaveLength(0);
	expect(frame(70)).toEqual(moving);
});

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
	const starting = frame(999);
	expect(starting.filter((s) => s === tile(boot[0]))).toHaveLength(pods);
	expect(starting.filter((s) => s === tile(bootSupport[0]))).toHaveLength(blades);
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

it.each([
	{ pins: [4, 0], count: 1 },
	{ pins: [2, 2], count: 2 },
	{ pins: [1, 3], count: 5 },
	{ pins: [0, 4], count: 10 },
])('mounts one keyed carton per active processor with $count Pods, including rewind', ({ pins, count }) => {
	const play = new Playback(chapter('shared-machine/2'), pins);
	const host = play.receipt.fitted![2].host!;
	const worker = play.stations[2].worker!;
	const draw = podRack(host, worker);
	const sheet = {} as HTMLImageElement;
	const cargo = {} as HTMLImageElement;
	prepareCargo(cargo);
	const drawImage = vi.fn<(image: CanvasImageSource, ...coords: number[]) => void>();
	const c = { drawImage, fillRect() {}, save() {}, beginPath() {}, rect() {}, clip() {}, restore() {} } as unknown as CanvasRenderingContext2D;
	const mounts = rackMounts(host.capacity);
	function cases(time: number) {
		play.seek(time);
		drawImage.mockClear();
		draw(c, sheet, 0, 0, time, false);
		return drawImage.mock.calls.filter(([art]) => art === cargo);
	}
	expect(cases(1003)).toHaveLength(0);
	for (const time of [2984, 6166.91, 2984]) {
		const loads = cases(time);
		expect(loads).toHaveLength(count);
		for (const pod of host.placements.at(-1)!.pods) {
			const job = worker.slots[pod.slot]!;
			const [u, v, w, h, left] = cartonFrame(1, job.key);
			expect(loads.some(([, sx, sy, width, height, x]) =>
				sx === u && sy === v && width === w && height === h &&
				x === mounts[pod.offset].dx + left)).toBe(true);
		}
	}
	if (count === 10) {
		expect(cases(10850)).toHaveLength(10);
		expect(cases(11004)).toHaveLength(0);
	}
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

it('restores power to an empty rack before its host can serve again, even on rewind', () => {
	const play = new Playback(chapter('keep-three/1'), [3, 0, 0]);
	const h1 = play.stations[2];
	const frame = rack(play, 2);
	expect(frame(5999).filter((s) => web.map(tile).includes(s))).toHaveLength(2);
	expect(h1.loss).toBeUndefined();
	frame(6000);
	expect(h1.loss).toMatchObject({ at: 6000, until: 12000 });
	expect(frame(12000)).toEqual([tile(base[0]), tile(empty[0]), tile(empty[0])]);
	expect(h1.loss).toBeUndefined();
	expect(h1.waiting[0].text).toContain('8 s until ready');
	frame(11999);
	expect(h1.loss?.op).toBe('off');
	expect(h1.waiting).toHaveLength(0);
	frame(14500);
	expect(h1.loss).toBeUndefined();
	expect(h1.waiting).toHaveLength(1);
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
