import { FieldSession } from '../field-db/session';
import { defaults, type DatabaseScenario } from '../field-db/rules';
import { exchangeBoard } from '../link-exchange-board';
import type { Machine } from '../topology';
import { choice, panel, playBySecond, type FloorSetting, type FloorTrial } from './trial';

export class FieldDistrict implements FloorTrial {
	readonly board: ReturnType<typeof exchangeBoard>;
	private sim: FieldSession;
	constructor(
		private definition: DatabaseScenario,
		stage = 0,
		settings = defaults(definition),
	) {
		this.board = exchangeBoard(definition.client + ' API', definition.storeName, definition.engine ?? 'postgresql');
		this.sim = new FieldSession(definition, stage, settings);
		for (const n of this.board.nodes) {
			if (n.id.startsWith('p')) n.art = 'object-store';
		}
	}
	get time() {
		return this.sim.time / 1000;
	}
	get now() {
		return this.sim.time;
	}
	get done() {
		return this.sim.done;
	}
	get flow() {
		return this.sim.flow;
	}
	get replyFlow() {
		return this.sim.replyFlow;
	}
	get traffic() {
		return this.sim.traffic;
	}
	/** The session plays by the ms. Its cable meters are published at the end of each second. */
	advanceTo(ms: number) {
		playBySecond(this, ms, this.play);
	}
	private readonly play = (until: number) => this.sim.advanceTo(until, until % 1000 === 0);
	queue(n: Machine) {
		return /^p[0-3]$/.test(n.id) ? this.sim.queue(Number(n.id.slice(1))) : 0;
	}
	condition(_id: string) {
		return '';
	}
	view() {
		const s = this.sim.snapshot(),
			def = this.definition;
		const settings: FloorSetting[] = [
			choice(
				'Workload',
				this.sim.wave.name,
				def.waves.map((w) => w.name),
				(v) => {
					this.sim = new FieldSession(
						def,
						def.waves.findIndex((w) => w.name === v),
						this.sim.settings,
					);
				},
			),
		];
		for (const slot of def.slots)
			if ((slot.unlock ?? 0) <= this.sim.stage)
				settings.push({
					kind: 'choice',
					label: slot.label,
					value: this.sim.settings[slot.id],
					choices: slot.options.map(([value, label]) => ({ value, label })),
					change: (v) => {
						this.sim = this.sim.replay({ ...this.sim.settings, [slot.id]: v });
					},
				});
		return panel(
			this.sim.wave.objective,
			[
				...s.stats.map((r) => ({
					label: r.op + ' correct and on time',
					value: r.good + '/' + r.offered,
				})),
				{ label: 'Late replies', value: s.outcomes.late },
				{ label: 'Incorrect outcomes', value: s.outcomes.incorrect },
				{ label: 'Unanswered requests', value: s.outcomes.unanswered },
				{ label: 'Final record discrepancies', value: s.stateErrors },
			],
			settings,
			s.problem
				? s.problem.incident + ' · ' + s.problem.status + ' · ' + (s.problem.deliveryLatency ?? s.problem.latency) + ' ms'
				: def.promise,
		);
	}
	inspect(n: Machine) {
		return panel(n.label, [{ label: 'Queued disk work', value: this.queue(n) }]);
	}
	replay(keep: boolean) {
		return new FieldDistrict(this.definition, this.sim.stage, keep ? this.sim.settings : undefined);
	}
}
