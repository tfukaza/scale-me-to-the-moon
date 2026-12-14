import { expect, it } from 'vitest';
import { campaignScripts } from '../campaign-scripts';
import { chapterLocation } from '../chapters';
import { currentObjectiveIndex, type GuideContext } from '../guided-scripts';
import { starterInstallation } from '../workshop-design';
import { measure } from '../runtime';
import { installedMission } from '../workshop-run';

const id = 'idempotent-writes';
const script = campaignScripts[id]!;
const { chapter } = chapterLocation(id)!;
const current = (context: GuideContext) => script.objectives[currentObjectiveIndex(script, context)]?.id;
function experiment() {
	const board = starterInstallation(chapter, id);
	const queue = board.nodes.find(n => n.tool === 'queue')!;
	const db = board.nodes.find(n => n.tool === 'db')!;
	const context: GuideContext = { board, looked: false, metrics: {}, passed: false };
	function run() {
		const { passed, metrics } = measure(installedMission(id, board), {}, 7143);
		Object.assign(context, { passed, metrics, measured: structuredClone(board) });
	}
	return { context, queue, db, run };
}

it('hands the design to the player only after testing the second policy', () => {
	const { context, queue, db, run } = experiment();
	expect(chapter.title).toBe('Lost acknowledgement');
	expect(current(context)).toBe('look');
	context.looked = true;
	expect(current(context)).toBe('baseline');
	run();
	expect(current(context)).toBe('ack');
	expect(script.finding(context)).toBeTruthy();
	queue.settings.ack = 'After commit';
	expect(current(context)).toBe('compare');
	queue.settings.ack = 'On handoff';
	expect(current(context)).toBe('ack');
	queue.settings.ack = 'After commit';
	run();
	expect(context.metrics['Duplicate writes']).toBe(1);
	expect(script.finding(context)).toBeTruthy();
	expect(current(context)).toBeUndefined();
	expect(context.passed).toBe(false);
	db.settings.dedup = 'Reuse receipt';
	run();
	expect(context.passed).toBe(true);
	expect(script.finding(context)).toBeUndefined();
});

it('accepts an early solution without replaying the starter failure', () => {
	const { context, queue, db, run } = experiment();
	queue.settings.ack = 'After commit';
	db.settings.dedup = 'Reuse receipt';
	run();
	expect(context.passed).toBe(true);
	expect(current(context)).toBeUndefined();
});

it.each(['location-index','redis-hot-key','worker-capacity','api-gateway','last-seat-expiry','buffer-admission','auction-night-queue'])('%s hands off after a measured trial', goal => {
	const script = campaignScripts[goal]!;
	const board = starterInstallation(chapterLocation(goal)!.chapter,goal);
	const context: GuideContext = {board, looked:true, metrics:{}, passed:false};
	const current = () => script.objectives[currentObjectiveIndex(script,context)]?.id;
	const run = () => Object.assign(context,measure(installedMission(goal,board),{},7143),{measured:structuredClone(board)});
	expect(current()).toBe('baseline');
	run();
	expect(current()).toBe('experiment');
	const cue = script.objectives[1].cue;
	if (cue.kind !== 'inspect') throw new Error('Missing trial');
	const station = cue.station(board)!;
	if (!cue.choice) throw new Error('Missing experiment setting');
	const key = cue.point.slice('policy:'.length);
	if (key === '$level') station.level = Number(cue.choice);
	else station.settings[key] = cue.choice;
	expect(current()).toBe('compare');
	run();
	expect(context.passed).toBe(false);
	expect(current()).toBeUndefined();
	expect(script.finding(context)).toBeTruthy();
});
