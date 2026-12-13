import { describe, expect, it } from 'vitest';
import { leaseFiber } from '../../factory/public-ingress';
import { link, place, type Kind } from '../../factory/topology';
import { drillById, startingDesign, type Design } from '../../redundancy/scenarios';
import { finishAt, gradeCases, qualificationFaults, qualify, tripAt } from '../../redundancy/trial';
import { allChapterGoals } from '../installed-profiles';
import { OutageCases } from '../outage-cases';
import { score } from '../runtime';
import { webInterval } from '../simulation-profile';
import { starterInstallation } from '../workshop-design';
import { installedMission } from '../workshop-run';
import { solve } from './lab-solutions';

function install(d: Design, kind: Kind) {
	const n = kind === 'client' ? leaseFiber(d.board)! : place(d.board, kind, 760, 310)!;
	d.sites[n.id] = 'Site A';
	return n.id;
}
function wire(d: Design, a: string, b: string) {
	const node = (id: string) => d.board.nodes.find((n) => n.id === id)!;
	expect(link(d.board, node(a), node(b))).toBe(true);
}
/** The writer-recovery drill with two copies wired to the writer and the app, promotion and synchronous commits. */
function recoverable() {
	const drill = drillById.get('writer-recovery')!, d = startingDesign(drill);
	for (let i = 0; i < 2; i++) {
		const replica = install(d, 'replica');
		wire(d, 'db1', replica);
		wire(d, 'app1', replica);
	}
	d.synchronous = d.promote = true;
	return { drill, design: d };
}
const chapterOf = (id: string) => allChapterGoals.find(chapter => chapter.workloads.includes(id))!;
const installedFloor = () => starterInstallation(chapterOf('reader-failover'), 'reader-failover');
const play = (cases: OutageCases) => {
	for (let time = webInterval; !cases.done; time += webInterval) cases.advanceTo(time);
};

describe('OutageCases', () => {
	it('plays one trial per fault case, all to the end, and grades them as a qualification does', () => {
		const { drill, design } = recoverable();
		const cases = new OutageCases(design, drill, 7143);
		expect(cases.trials).toHaveLength(qualificationFaults(design, drill).length);
		expect(cases.trials.length).toBeGreaterThan(1);
		expect(cases.done).toBe(false);
		play(cases);
		expect(cases.trials.every(trial => trial.done)).toBe(true);
		const graded = gradeCases(design, drill, cases.trials.map(trial => trial.snapshot()));
		expect(graded).toEqual(qualify(design, drill));
		expect(graded.passed).toBe(true);
	});

	it('shows the first case on the floor and reports its events once', () => {
		const { drill, design } = recoverable();
		const cases = new OutageCases(design, drill, 7143);
		const visible = cases.visible!;
		expect(visible).toBe(cases.trials[0]);
		// The fault is reported as the second before it ends.
		const lastStep = tripAt * 1000 - webInterval;
		for (let time = webInterval; time <= lastStep; time += webInterval) cases.advanceTo(time);
		expect(cases.events()).toEqual([]);
		cases.advanceTo(lastStep + webInterval);
		expect(cases.events()).toMatchObject([{ at: tripAt }]);
		expect(cases.events()).toEqual([]);
		expect(cases.floor(installedFloor()).traffic).toBe(visible.traffic);
	});

	it('has nothing to play when the design holds nothing that can fail', () => {
		const drill = drillById.get('writer-recovery')!, design = startingDesign(drill);
		design.board.nodes = design.board.nodes.filter(n => n.kind !== 'primary');
		const cases = new OutageCases(design, drill, 7143);
		expect(cases.trials).toEqual([]);
		expect(cases.visible).toBeUndefined();
		expect(cases.done).toBe(true);
		expect(cases.events()).toEqual([]);
	});
});

describe('redundancy drills on the installed floor', () => {
	it('plays the fault cases on the shared loop with the first case on the floor', () => {
		const id = 'reader-failover', board = starterInstallation(chapterOf(id), id);
		solve(id, board);
		const mission = installedMission(id, board);
		const run = mission.start({}, 7143);
		run.step();
		// The run lasts the whole drill at the web pace, not one blocking step.
		expect(run.done).toBe(false);
		const floor = run.floor()!;
		expect(floor.board.nodes.length).toBe(board.nodes.length);
		// The first copy of the publication is crossing the replication cable.
		expect(floor.traffic!.legs.some(leg => leg.kind === 'background')).toBe(true);
		expect(run.snapshot()['Qualified fault cases (%)']).toBe(0);
		const labels: string[] = [];
		while (!run.done) {
			run.step();
			for (const event of run.events()) labels.push(event.label);
		}
		expect(run.time).toBe(finishAt * 1000);
		expect(labels.some(label => label.endsWith('failed.'))).toBe(true);
		expect(labels.some(label => label.endsWith('restored.'))).toBe(true);
		expect(score(mission, run)).toMatchObject({ passed: true, metrics: { 'Qualified fault cases (%)': 100 } });
	});

	it('fails the starter floor, whichever seed plays it', () => {
		const id = 'reader-failover', board = starterInstallation(chapterOf(id), id);
		for (const seed of [7143, 4919]) {
			const mission = installedMission(id, board);
			const run = mission.start({}, seed);
			while (!run.done) run.step();
			expect(score(mission, run)).toMatchObject({ passed: false, metrics: { 'Qualified fault cases (%)': 0 } });
		}
	});
});
