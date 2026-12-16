import { expect, it } from 'vitest';
import { campaign } from '../course';
import { seniorClusters } from '../advanced-fleet-cluster';
import { runCluster } from '../advanced-fleet-run';
import { Playback } from '../playback';
import { podRack, rackMounts } from '../pod-rack';
import { boot, web, upgrade } from '../pod-rack.json';

const [, , release, trial] = seniorClusters;
const pass = [1, 1, 1, 0, 0, 0];

it('separates the requested release from the serving edition during placement and probe failures', () => {
	const blocked = runCluster(release, release.start, 7143);
	const failed = runCluster(release, [1, 1, 1, 1, 0, 0], 7143);
	expect(blocked.fitted![1].controller!.at(-1)).toMatchObject({
		ready: 2, pending: 1, failed: 0, rollout: '2×v1 → v3',
	});
	expect(failed.fitted![1].controller!.at(-1)).toMatchObject({
		ready: 2, pending: 0, failed: 1, rollout: '2×v1 · v3 failed',
	});
	for (const run of [blocked, failed]) {
		expect(run.checks[2].value).toBe(0);
		const old = run.marks.find((m) => m.op === 'reply' && (m.request?.at ?? 0) >= 6000);
		expect(old?.order?.actual[0].revision).toBe(1);
		expect(old?.order?.wanted[0].revision).toBe(2);
	}
});

it('seeks the live serving mix through a drain without rebooting the old housing', () => {
	const play = new Playback(campaign.find((s) => s.key === 'kits/release-day/1')!, pass);
	const host = play.receipt.fitted![2].host!;
	const draw = podRack(host);
	const mounted: string[] = [];
	const sheet = {} as HTMLImageElement;
	const tile = (u: number, v: number) => u + '/' + v;
	const uses = (cells: number[][]) => cells.some(([u, v]) => mounted.includes(tile(u, v)));
	const pen = {
		drawImage(_art: HTMLImageElement, u: number, v: number) { mounted.push(tile(u, v)); },
		fillRect() {},
	} as unknown as CanvasRenderingContext2D;
	const state = (at: number) => {
		play.seek(at);
		mounted.length = 0;
		draw(pen, sheet, 0, 0, at, false);
		return play.stations[1].pods?.rollout;
	};
	expect(state(4999)).toBe('2×v1');
	expect(state(5000)).toBe('2×v1 · v2 boot');
	expect(uses(boot)).toBe(true);
	expect(state(6000)).toBe('1×v1 · 1×v2 · v1 drain');
	const mix = play.receipt.marks.filter((m) => m.op === 'reply' && m.request && m.request.at >= 6000 && m.request.at < 7000);
	expect(new Set(mix.map((m) => m.order?.actual[0].revision))).toEqual(new Set([1, 2]));
	expect(uses(boot)).toBe(false);
	expect(uses(web) && uses(upgrade)).toBe(true);
	const draining = host.placements.find((p) => p.at === 6000);
	expect(draining?.pods.some((p) => p.draining && !p.ready)).toBe(true);
	expect(draining?.used).toBe(3);
	expect(state(7000)).toBe('1×v1 · 1×v2 · v2 boot');
	expect(state(8000)).toBe('2×v2 · v1 drain');
	expect(state(9000)).toBe('2×v2');
	expect(host.placements.at(-1)?.used).toBe(2);
	expect(state(5999)).toBe('2×v1 · v2 boot');
	expect(uses(boot)).toBe(true);
	expect(play.receipt.checks[2].value).toBe(1400);
});

it('maps real rejection and both serving Deployments to their pads, including late v2 trial traffic', () => {
	const overload = runCluster(trial, pass, 7143);
	expect(overload.checks[0].value).toBeCloseTo(90.97);
	expect(overload.marks[overload.checks[0].focus!].diagnosis).toEqual({
		pad: 1, summary: '2 Pods busy · cannot meet 200 ms',
	});
	const stuck = runCluster(trial, [1, 1, 2, 0, 1, 2], 7143);
	expect(stuck.checks[1].value).toBe(120);
	const late = (r: typeof stuck) => new Set(r.marks
		.filter((m) => m.op === 'reply' && (m.request?.at ?? 0) >= 16000 && m.slip?.complete)
		.map((m) => m.from));
	expect(late(stuck)).toEqual(new Set([3]));
	const win = runCluster(trial, [2, 1, 2, 0, 1, 2], 7143);
	expect(win.checks.map((c) => c.value)).toEqual([99.6875, 1200, 200, 200, 2.92]);
	expect(late(win)).toEqual(new Set([1, 3]));
});

it('returns blade mounts in allocation order, including the folded row', () => {
	expect(rackMounts(3)).toEqual([
		{ slot: 0, dx: -24, dy: -14 }, { slot: 1, dx: 0, dy: 0 }, { slot: 2, dx: 24, dy: 14 },
	]);
	expect(rackMounts(10).map(({ dx, dy }) => [dx, dy])).toEqual([
		[-12, -21], [0, -14], [12, -7], [24, 0], [36, 7],
		[12, 21], [0, 14], [-12, 7], [-24, 0], [-36, -7],
	]);
});
