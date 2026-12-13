import { accessBoard } from '../access-board';
import { accessRuleLabels, type AccessScenario, type AccessSettings } from '../access-scenarios';
import { accessDecisionLabels, AccessSession } from '../access-session';
import type { Machine } from '../topology';
import { panel, type FloorSetting, type FloorTrial } from './trial';

export class AccessDistrict implements FloorTrial {
	readonly board;
	private session: AccessSession;

	constructor(readonly scenario: AccessScenario, settings = scenario.defaults) {
		this.board = accessBoard(scenario);
		this.session = new AccessSession(scenario, settings);
	}

	get done() { return this.session.done; }
	get time() { return this.session.time; }
	get now() { return this.session.now; }
	get flow() { return this.session.flow; }
	get replyFlow() { return this.session.replyFlow; }
	get traffic() { return this.session.traffic; }
	advanceTo(ms: number) { this.session.advanceTo(ms); }
	queue() { return 0; }
	condition() { return ''; }

	private change(settings: Partial<AccessSettings>) {
		if (this.session.done) {
			this.session = new AccessSession(this.scenario, { ...this.session.settings, ...settings });
		} else {
			this.session.changePolicy(settings);
		}
	}

	view() {
		const { scenario } = this;
		const current = this.session.snapshot();
		const settings: FloorSetting[] = [];
		for (const key of ['read', 'write'] as const) {
			const options = key === 'read' ? scenario.readOptions : scenario.writeOptions;
			if (options.length) settings.push({
				kind: 'choice',
				label: key === 'read' ? 'Read rule' : 'Edit rule',
				value: this.session.settings[key],
				choices: options.map((rule) => ({ value: rule, label: accessRuleLabels[rule] })),
				change: (value) => {
					const rule = options.find((option) => option === value);
					if (rule) this.change({ [key]: rule });
				},
			});
		}
		if (scenario.cached) settings.push({
			kind: 'choice',
			label: 'Check authorization',
			value: this.session.settings.cacheOrder,
			choices: [
				{ value: 'before-cache', label: 'Before looking in cache' },
				{ value: 'after-miss', label: 'Only on cache miss' },
			],
			change: (value) => {
				if (value === 'before-cache' || value === 'after-miss') this.change({ cacheOrder: value });
			},
		});
		const last = (current.done && current.traces.findLast((trace) => !trace.correct)) || current.traces.at(-1);
		if (!last) return panel(scenario.promise, this.results(), settings, scenario.description);
		const reply = last.output === undefined ? accessDecisionLabels[last.decision] : String(last.output);
		const expected = last.correct ? '' : ' · Expected ' + accessDecisionLabels[last.request.expected];
		return panel(scenario.promise, this.results(), settings,
			last.request.actorLabel + ' · ' + last.request.label + ' · ' + reply + expected);
	}

	inspect(node: Machine) {
		const current = this.session.snapshot();
		if (node.id === 'store')
			return panel(node.label, current.resources.map((resource) => ({ label: resource.label, value: resource.value })));
		return this.view();
	}

	results() {
		const current = this.session.snapshot();
		return [
			{ label: 'Correct requests', value: current.correct + '/' + current.offered },
			{ label: 'Protected releases', value: current.releases },
			{ label: 'Unauthorized writes', value: current.unwantedWrites },
		];
	}

	replay(keep: boolean) {
		return new AccessDistrict(this.scenario, keep ? this.session.settings : undefined);
	}
}
