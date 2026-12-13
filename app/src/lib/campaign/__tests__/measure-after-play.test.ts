import { describe, expect, it } from 'vitest';
import { allChapterGoals } from '../installed-profiles';
import { isLabWorkload } from '../lab-profiles';
import { campaignFrames } from '../measure';
import { score } from '../runtime';
import type { Installation } from '../equipment';
import { starterInstallation } from '../workshop-design';
import { installedMission } from '../workshop-run';
import { MeasurePlayback } from '../../measure/playback';
import { RunRecorder } from '../../measure/run';
import { prepare, solve } from './lab-solutions';

/**
 * A measurement always starts a fresh engine on a copy of the board. Its result must not depend on what the
 * live floor did before it, on the speed it is played at, or on how unevenly the frames arrive.
 */
function headless(id: string, board: Installation) {
	const mission = installedMission(id, structuredClone(board));
	const run = mission.start({}, 7143);
	run.finish();
	const result = score(mission, run);
	return { passed: result.passed, metrics: result.metrics, evidence: result.evidence };
}

function measuredAfterPlay(id: string, board: Installation, finishNow: boolean) {
	// The floor has been playing on this board for a while, and the player tried a request by hand.
	const live = installedMission(id, board).start({}, 7143);
	const played = Math.floor(live.duration / live.interval * 0.37);
	for (let i = 0; i < played; i++) live.step();
	if (live.roles.length) live.practice(live.roles[0], 1);
	// Measure: a copy of the board, a fresh run, played by the loop through the journal.
	const design = structuredClone(board);
	const contract = installedMission(id, design);
	const run = contract.start({}, 7143);
	const recorder = new RunRecorder(7143, contract.title);
	const player = new MeasurePlayback(campaignFrames(contract, run), recorder, () => {}, () => {}, undefined, () => run.time);
	let playhead = player.start();
	if (finishNow) player.finish();
	// An uneven frame rate: the playhead moves a different distance every frame, sometimes many intervals at once.
	for (let frame = 0; !player.over; frame++) {
		playhead = Math.min(playhead + [0.06, 3.4, 0.82, 18][frame % 4] * run.interval, player.reached + 18 * run.interval);
		player.advance(playhead);
		// The floor the player left is not the one being measured: it can go on without changing the result.
		if (frame % 50 === 0 && !live.done) live.step();
	}
	const result = score(contract, run);
	return { passed: result.passed, metrics: result.metrics, evidence: result.evidence, log: recorder.log };
}

describe('a measurement after live play', () => {
	for (const rank of ['New Grad', 'Junior', 'Senior', 'Staff'] as const) {
		it('equals a headless run for every ' + rank + ' goal', () => {
			let index = 0;
			for (const chapter of allChapterGoals) {
				if ((chapter.tier ?? 'New Grad') !== rank) continue;
				for (const id of chapter.workloads) {
					const board = starterInstallation(chapter, id);
					if (isLabWorkload(id)) prepare(id, board);
					else solve(id, board);
					const before = JSON.stringify(board);
					const expected = headless(id, board);
					const { log, ...measured } = measuredAfterPlay(id, board, index++ % 3 === 2);
					expect(measured, id).toEqual(expected);
					// Neither run may write to the board it was given.
					expect(JSON.stringify(board), id).toBe(before);
					// The journal ends with the result of every target.
					expect(log.cases[0].elapsed, id).toBe(installedMission(id, board).start({}, 7143).duration / 1000);
				}
			}
			expect(index).toBeGreaterThan(0);
		}, 300_000);
	}

	it('writes the same journal however the measurement is played', () => {
		const chapter = allChapterGoals.find(entry => entry.workloads.includes('network-bandwidth'))!;
		const board = starterInstallation(chapter, 'network-bandwidth');
		const slow = measuredAfterPlay('network-bandwidth', board, false).log;
		const skipped = measuredAfterPlay('network-bandwidth', board, true).log;
		expect(slow).toEqual(skipped);
		expect(slow.cases[0].events.some(event => event.kind === 'result')).toBe(true);
	});
});
