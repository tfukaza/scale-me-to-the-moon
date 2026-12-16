import { expect, it } from 'vitest';
import { InfrastructureRun } from '../../../game/infrastructure/runtime';
import { hybridBurst, interruptedBurst, seniorClusters, type Cluster } from '../advanced-fleet-cluster';
import { installed, runCluster } from '../advanced-fleet-run';
import type { Receipt } from '../types';
import { WorkerTrace } from '../worker-trace';
import { advancedFleetWins as wins, interruptedBurstWin } from './advanced-fleet-wins';

const [, farm, release] = seniorClusters;
const play = (card: Cluster, pins = card.start) => runCluster(card, pins, 7143);
const host = (r: Receipt, pad: number) => r.fitted![pad].host!;
const at = (r: Receipt, pad: number, time: number) =>
	host(r, pad).placements.findLast((frame) => frame.at <= time)!.pods;
const evidence = (r: Receipt, check: number) => r.marks[r.checks[check].focus!];

it('keeps each sidecar with its Pod and releases the last unit exactly when a CronJob finishes', () => {
	const short = play(farm, [1, 1, 1, 2, 1, 1, 1]);
	expect(short.checks[0].value).toBeCloseTo(88.94);
	expect(evidence(short, 0).diagnosis).toEqual({
		pad: 3,
		summary: 'Apps 4/5 · 2 Node.js + 2 sidecars · Node.js needs 2',
	});
	const wide = play(farm, [1, 1, 1, 2, 2, 1, 1]);
	expect(wide.checks.map((c) => c.value)).toEqual([100, 10, 3400, 9.1]);
	expect(host(wide, 3).capacity).toBe(7);
	const during = at(wide, 3, 3003);
	expect(during.map((p) => [p.image, p.offset, p.units, p.sidecar])).toEqual([
		['nodejs', 0, 2, true],
		['nodejs', 2, 2, true],
		['nodejs', 4, 2, true],
		['ffmpeg', 6, 1, false],
	]);
	expect(at(wide, 3, 3004)).toEqual(during.slice(0, 3));
	expect(at(wide, 3, 5000)[3]).toMatchObject({ offset: 6, ready: false });
	expect(at(wide, 3, 6000)[3]).toMatchObject({ offset: 6, ready: true });
	expect(at(wide, 3, 6000)[3].slot).not.toBe(during[3].slot);
});

it('diagnoses which occupant lost a slot at each point of a logging versus export conflict', () => {
	const loss = play(farm, [1, 1, 1, 2, 0, 1, 2]);
	expect(loss.checks.map((c) => c.value)).toEqual([100, 7, 2803, 7]);
	expect(evidence(loss, 2).diagnosis).toEqual({
		pad: 3,
		summary: 'Apps 4/4 · 3 Node.js + 1 FFmpeg · DaemonSet needs 1',
	});
	expect(evidence(loss, 1).diagnosis).toEqual({
		pad: 3,
		summary: 'Apps 4/4 · 3 Node.js + 1 OTel · FFmpeg needs 1',
	});
	const win = play(farm, wins[1]);
	expect(win.checks.map((c) => c.value)).toEqual([100, 10, 3400, 7.7]);
	const full = at(win, 3, 2000);
	expect(full.map((p) => p.image)).toEqual(['nodejs', 'nodejs', 'nodejs', 'ffmpeg', 'otel']);
	expect(at(win, 3, 3004)[3]).toEqual({ ...full[4], offset: 3 });
	const worker = new WorkerTrace(3, win.marks);
	for (const t of [1003, 1004, 3003, 3004, 6004, 1600]) {
		worker.seek(t);
		const live = at(win, 3, t).find((p) => p.image === 'ffmpeg');
		if (t === 1003 || t === 3004) expect(worker.busy).toBe(0);
		else expect(worker.slots[live!.slot]).toMatchObject({ at: t === 6004 ? 6004 : 1004 });
	}
});

it('distinguishes a full host from a failed readiness probe and a successful rollout', () => {
	const blocked = play(release);
	expect(evidence(blocked, 2).diagnosis).toEqual({ pad: 2, summary: 'Host 2/2 · 2 Node.js · Rollout needs 1' });
	const failed = play(release, [1, 1, 1, 1, 0, 0]);
	expect(evidence(failed, 2).diagnosis).toEqual({ pad: 2, summary: 'Host · v3 failed readiness' });
	expect(evidence(failed, 2).at).toBeGreaterThan(6000);
	expect(at(failed, 2, 5999)[2]).toMatchObject({ version: 3, ready: false, failed: false });
	expect(at(failed, 2, 6000)[2]).toMatchObject({ version: 3, ready: false, failed: true });
	const win = play(release, wins[2]);
	expect(at(win, 2, 6000)[2]).toMatchObject({ version: 2, ready: true, failed: false });
	expect(win.checks[2].value).toBe(1400);
});

it('keeps unfinished work on its own motor after close and stops interrupted work at actual withdrawal', () => {
	const loss = play(hybridBurst);
	const owed = evidence(loss, 1);
	expect(owed.diagnosis).toEqual({ pad: 4, summary: '#' + owed.key + ' due at 24504 ms · closed at 24000 ms' });
	const worker = new WorkerTrace(4, loss.marks);
	worker.seek(loss.duration);
	expect(worker.busy).toBe(3);
	expect(worker.active).toMatchObject({ at: 19004, until: 24504, key: owed.key });
	const interrupted = play(seniorClusters[0], [1, 0, 1, 2, 0, 0, 0]);
	const gpu = new WorkerTrace(2, interrupted.marks);
	gpu.seek(4999);
	expect(gpu.busy).toBe(3);
	gpu.seek(5000);
	expect(gpu.busy).toBe(0);
	expect(at(interrupted, 2, 5000)).toEqual([]);
});

it('agrees with real controller snapshots on every advanced host, with no billing or scheduling changes', () => {
	for (const [i, card] of [...seniorClusters, hybridBurst, interruptedBurst].entries()) {
		const pins = card === hybridBurst ? wins[9] : card === interruptedBurst ? interruptedBurstWin : wins[i];
		const result = play(card, pins);
		const run = new InfrastructureRun(installed(card, pins), card.demand, 7143);
		const times = new Set([0, 1100, 3004, 5504, 8700, 10600, 13500]);
		for (const pad of card.hostPads) {
			const h = host(result, pad);
			for (const pose of h.placements) times.add(pose.at);
			for (const [i, [start, end]] of h.busy!.entries()) {
				if (end <= start || (i && start < h.busy![i - 1][0])) throw Error('Invalid CPU reservation');
			}
		}
		for (const time of [...times].sort((a, b) => a - b)) {
			run.advanceTo(time + 0.001);
			for (const [index, node] of run.snapshot().nodes.entries()) {
				const pad = card.hostPads[index];
				expect(host(result, pad).capacity).toBe(node.size);
				const pods = at(result, pad, time);
				expect(pods.map((p) => p.id)).toEqual(node.pods.map((p) => p.id));
				expect(pods.reduce((sum, p) => sum + p.units, 0)).toBe(node.used);
				for (const pod of node.pods) {
					if (pod.image !== 'nodejs' || pod.phase !== 'ready') continue;
					const slot = pods.find((p) => p.id === pod.id)!.slot;
					expect(host(result, pad).busy!.some(([a, b, s]) => s === slot && a <= run.now && run.now < b)).toBe(pod.busy);
				}
			}
		}
		run.advanceTo(result.duration);
		expect(result.checks.at(-1)!.value).toBe(run.snapshot().cost);
	}
});
