import { describe, expect, it } from 'vitest';
import { Digest, withTraffic } from '../../game/__tests__/digest';
import { cases, designFor } from '../cases/catalog';
import { IncidentTrial } from '../cases/trial';
import { CityWorld } from '../city/world';
import { Factory } from '../engine';
import { districts } from '../floor/catalog';
import { ClusterDistrict } from '../floor/cluster-district';
import { makeTrial } from '../floor/session';
import { playSeconds } from '../floor/trial';
import { newService, serviceSnapshot } from '../service';
import { link, offers, place, starter } from '../topology';
import { Sandbox } from '../sandbox';
import { Tutorial, tutorialBoard } from '../tutorial';
import { connectedSandbox } from './connected-sandbox';
import { wiredMachine } from './wired-machine';

/**
 * Golden outcomes for the simulations no chapter goal reaches: the Sandbox, the Everything Floor and its
 * district drills, the Incident Lab, the tutorial and the web engine in open-ended live play.
 *
 * Each of these is replaced by the one engine in a later stage. Until its stage, its entry here must not change.
 */
const seeds = [7143, 4919];
type Outcomes = Record<string, unknown>;
const golden = (name: string, outcomes: Outcomes) =>
	expect(JSON.stringify(outcomes, null, '\t') + '\n').toMatchFileSnapshot('./golden/' + name + '.json');

describe('golden standalone outcomes', () => {
	it('keeps every Everything Floor district drill', async () => {
		const outcomes: Outcomes = {};
		for (const id of districts.flatMap(district => district.drills.map(drill => drill.id))) {
			const digest = new Digest();
			outcomes[id] = withTraffic(digest, () => {
				const trial = makeTrial(id);
				if (trial instanceof ClusterDistrict) trial.start();
				let seconds = 0;
				for (; seconds < 380 && !trial.done; seconds++) {
					playSeconds(trial);
					digest.json(trial.view().stats).json(trial.flow).json(trial.replyFlow);
					for (const node of trial.board.nodes) digest.num(trial.queue(node)).str(trial.condition(node.id));
				}
				const results = trial.results?.();
				return { done: trial.done, seconds, results, digest: digest.json(results).hex() };
			});
		}
		await golden('districts', outcomes);
	}, 300_000);

	it('keeps the connected Everything Floor', async () => {
		const digest = new Digest();
		const outcome = withTraffic(digest, () => {
			const city = new CityWorld();
			for (let second = 0; second < 600; second++) {
				city.tick();
				digest.json(city.metrics());
			}
			digest.json(city.s);
			return { metrics: city.metrics(), scorecard: city.scorecard(), digest: digest.hex() };
		});
		await golden('city', { 'reference city, 600 s': outcome });
	}, 300_000);

	it('keeps every Incident Lab case', async () => {
		const outcomes: Outcomes = {};
		for (const brief of cases)
			for (const seed of seeds) {
				const digest = new Digest();
				outcomes[brief.id + ' | ' + seed] = withTraffic(digest, () => {
					const trial = new IncidentTrial(brief, designFor(brief), seed);
					while (!trial.done) {
						trial.tick();
						digest.json(trial.frames.at(-1));
					}
					return { result: trial.result, digest: digest.json(trial.result).hex() };
				});
			}
		await golden('incidents', outcomes);
	}, 300_000);

	it('keeps the Sandbox', async () => {
		const outcomes: Outcomes = {};
		for (const seed of seeds) {
			const digest = new Digest();
			outcomes['three products, 20 minutes | ' + seed] = withTraffic(digest, () => {
				let sim = connectedSandbox(seed);
				wiredMachine(sim.state.board, 'cache', 780, 70);
				for (const module of ['shop', 'video', 'links'] as const) sim.launch(module);
				for (let second = 0; second < 20 * 60; second++) {
					// Half way, the run is saved and reopened, as a page reload does.
					if (second === 10 * 60) sim = Sandbox.restore(JSON.stringify(sim.save()))!;
					sim.tick();
					digest.json(sim.state.total).json(sim.flow).json(sim.rent);
				}
				digest.json(sim.state);
				return { wave: sim.wave, total: sim.state.total, qualification: sim.qualification, digest: digest.hex() };
			});
		}
		await golden('sandbox', outcomes);
	}, 300_000);

	it('keeps the tutorial and open-ended live play on the web engine', async () => {
		const outcomes: Outcomes = {};
		for (const seed of seeds) {
			const digest = new Digest();
			outcomes['tutorial, 90 s | ' + seed] = withTraffic(digest, () => {
				const board = tutorialBoard(), guide = new Tutorial();
				const sim = new Factory(board, offers[0], seed, newService('online'), guide.workload);
				const app = place(board, 'app', 230, 140)!, db = place(board, 'primary', 460, 220)!;
				link(board, board.nodes[0], app);
				link(board, app, db);
				guide.invalidate();
				let finished = 0;
				for (let second = 0; second < 90; second++) {
					guide.tick(sim);
					digest.json(sim.flow).json(sim.replyFlow).num(sim.arrivals);
					for (const node of board.nodes) digest.num(sim.queue(node)).str(sim.condition(node.id));
					finished = sim.arrivals;
				}
				return { arrivals: finished, task: guide.snapshot(sim).task?.kind ?? null, digest: digest.hex() };
			});
			for (const offer of offers) {
				const live = new Digest();
				outcomes['live play, ' + offer.id + ', 150 s | ' + seed] = withTraffic(live, () => {
					const board = starter('connected');
					wiredMachine(board, 'cache', 780, 70);
					let finished = 0;
					const engine = () => {
						const fresh = new Factory(board, offer, seed, newService('online'));
						fresh.workloadReplyObserved = (trace) => {
							finished++;
							live.num(trace.id).num(trace.start).num(trace.ms).flag(trace.ok).flag(trace.stale).num(trace.version);
						};
						return fresh;
					};
					let sim = engine();
					for (let second = 0; second < 150; second++) {
						// Half way, the run is saved and carried on by a fresh engine, as a page reload does.
						if (second === 75) {
							const saved = JSON.parse(JSON.stringify(sim.checkpoint()));
							sim = engine();
							sim.restore(saved);
						}
						sim.tick();
						live.json(sim.flow).json(sim.replyFlow);
						for (const node of board.nodes) live.num(sim.queue(node)).str(sim.condition(node.id));
					}
					live.json(sim.surges.last).json(serviceSnapshot(sim.service));
					return { finished, surge: sim.surges.last?.score ?? null, digest: live.hex() };
				});
			}
		}
		await golden('live-web', outcomes);
	}, 300_000);
});
