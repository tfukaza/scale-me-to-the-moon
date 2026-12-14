import { findChapter } from '../campaign/chapters';
import { starterInstallation, buildFromScratch } from '../campaign/workshop-design';
import { installedMission } from '../campaign/workshop-run';
import {
	initializeSettings,
	inspectorSettings,
	setInspectorField,
	workshopTools,
} from '../campaign/inspector-profiles';
import { attach, equipment, install, installSqlite, portsMatch, type Installation } from '../campaign/equipment';
import { nearestOpenTile, growDeckFor } from '../factory/topology';
import { measure, score, type Mission } from '../campaign/runtime';
import { LiveAttempt } from '../campaign/live-attempt';
import { clusterById, score as clusterScore } from '../campaign/infrastructure';
import { clusterProfiles, permitted } from '../campaign/cluster-profiles';
import { InfrastructureRun } from '../game/infrastructure/runtime';
import { seasonById, servicesByChapter } from '../campaign/seasons';
import { emptyLine, servicePlan, services } from '../campaign/calendar-service';
import { initialPolicy, portfolio, type Policy } from '../game/resources/portfolio';
import type { RunEvidence } from '../game/model-run';

interface Choice {
	label: string;
	apply: () => void;
	active?: boolean;
}
interface Slot {
	name: string;
	help?: string;
	choices: Choice[];
}
interface Station {
	name: string;
	detail: string;
	slots: Slot[];
}
interface Report {
	passed: boolean;
	rows: ReturnType<typeof clusterScore>;
	evidence?: readonly RunEvidence[];
}
export interface Bench {
	title: string;
	brief: string;
	targets: string;
	stations: () => Station[];
	measure: () => Report;
	installation?: Installation;
	live?: () => LiveAttempt | undefined;
}
const seed = 7143;
function option(label: string, apply: () => void, active?: boolean): Choice {
	return { label, apply, active };
}
function slot(name: string, choices: Choice[], help?: string): Slot {
	return { name, choices, help };
}
function setting<T extends object, K extends keyof T>(
	target: T,
	key: K,
	label: string,
	values: T[K][],
	names?: string[],
) {
	return slot(
		label,
		values.map((value, index) =>
			option(
				names?.[index] ?? String(value),
				() => {
					target[key] = value;
				},
				target[key] === value,
			),
		),
	);
}
const range = (low: number, high: number) => Array.from({ length: high - low + 1 }, (_, i) => low + i);
function reading(label: string, n: number, goal?: number, max = false) {
	return {
		label,
		value: Number.isFinite(n) ? String(+n.toFixed(4)) : '—',
		goal: goal === undefined ? '' : (max ? '≤ ' : '≥ ') + goal,
		pass: goal === undefined || (Number.isFinite(n) && (max ? n <= goal : n >= goal)),
	};
}
function result(m: Mission, r: ReturnType<typeof measure>): Report {
	const rows = m.targets.map((t) => reading(t.metric, r.metrics[t.metric], t.threshold, t.maximum));
	for (const [label, n] of Object.entries(r.metrics))
		if (!m.targets.some((t) => t.metric === label)) rows.push(reading(label, n));
	return { passed: r.passed, rows, evidence: r.evidence };
}

/** A separate measurement bench. Edits only touch the local installation. */
export function bench(chapter: string, index = 0, carry?: Installation): Bench {
	const c = findChapter(chapter);
	if (!c || !c.workloads[index]) throw Error('Unknown goal');
	const goal = c.workloads[index];
	const cluster = clusterById.get(chapter);
	if (cluster) {
		const g = cluster.goals[index],
			plan = structuredClone(g.starter),
			profile = clusterProfiles[chapter];
		return {
			title: g.title,
			brief: g.story,
			targets: Object.entries(g.targets)
				.map(
					([key, n]) =>
						key +
						' ' +
						(key === 'cost' || key === 'first' ? '≤ ' : '≥ ') +
						n +
						(key === 'first' ? ' ms' : key === 'service' ? '%' : ''),
				)
				.join(' · '),
			stations() {
				const cards: Station[] = [];
				for (const h of plan.hosts) {
					const slots: Slot[] = [];
					if (profile.fields.includes('zone')) slots.push(setting(h, 'zone', 'Power zone', ['A', 'B']));
					if (profile.fields.includes('start') && h.purchase === 'on-demand') {
						slots.push(setting(h, 'start', 'Provision', ['always', 'scheduled', 'automatic']));
						if (h.start === 'scheduled')
							slots.push(
								setting(h, 'from', 'Start (s)', range(0, g.demand.duration)),
								setting(h, 'until', 'Stop (s)', range(1, g.demand.duration)),
							);
					}
					cards.push({ name: h.id, detail: h.width * h.height + ' units · ' + h.purchase, slots });
				}
				for (const w of plan.workloads) {
					const slots: Slot[] = [];
					for (const key of profile.fields) {
						switch (key) {
							case 'units':
								slots.push(setting(w, key, 'Units per Pod', range(1, 10)));
								break;
							case 'replicas':
								slots.push(setting(w, key, 'Replicas', range(1, 10)));
								break;
							case 'max':
								slots.push(setting(w, key, 'Replica limit', range(1, 10)));
								break;
							case 'autoscale':
								slots.push(setting(w, key, 'Autoscaling', [false, true], ['Fixed', 'Follow load']));
								break;
							case 'spread':
								slots.push(setting(w, key, 'Spread', ['pack', 'host', 'zone']));
								break;
							case 'volume':
								slots.push(setting(w, key, 'Storage', [false, true], ['Temporary', 'Persistent']));
								break;
						}
					}
					cards.push({ name: w.id, detail: w.controller, slots });
				}
				return cards;
			},
			measure() {
				if (!permitted(plan, g.starter, profile)) throw Error('Check replica limits and the host schedule.');
				const trial = new InfrastructureRun(plan, g.demand, seed);
				const history: string[][] = [];
				for (let second = 1; second <= g.demand.duration; second++) {
					trial.advanceTo(second * 1000);
					const snap = trial.snapshot();
					history.push(
						[
							second,
							snap.ready,
							snap.desired,
							snap.pending,
							snap.waiting,
							snap.completed,
							snap.reads,
							snap.served,
							snap.total,
							snap.cost,
						].map(String),
					);
				}
				const frame = trial.snapshot(),
					rows = clusterScore(frame, g.targets);
				rows.push(
					reading('Requests', frame.total),
					reading('Records read', frame.reads),
					reading('Completed jobs', frame.completed),
				);
				rows.push(reading('Peak pending Pods', frame.peakPending), reading('Idle cost (cr)', frame.idle));
				return {
					rows,
					passed: rows.every((row) => row.pass),
					evidence: [
						{
							title: 'Capacity and cumulative outcomes',
							columns: [
								'Time (s)',
								'Ready',
								'Desired',
								'Pending',
								'Waiting',
								'Jobs done',
								'Reads',
								'Served',
								'Offered',
								'Cost',
							],
							rows: history,
						},
					],
				};
			},
		};
	}
	const calendar = seasonById.get(chapter);
	if (calendar) {
		const season = calendar.plans[index],
			line = emptyLine(),
			demand = servicesByChapter[chapter];
		const p = { ...initialPolicy, start: season.peak, duration: season.length };
		const groups: [string, [keyof Policy, string, number, number, string[]?][]][] = [
			[
				'Cloud nodes',
				[
					['minimum', 'Minimum', 0, 24],
					['maximum', 'Limit', 1, 24],
					['interruptible', 'Lease', 0, 1, ['Standard', 'Interruptible']],
					['large', 'Size', 0, 1, ['Small', 'Large']],
					['dynamic', 'Provisioning', 0, 1, ['Fixed', 'Dynamic']],
					['spare', 'Spare equivalents', 0, 6],
					['idle', 'Idle hours', 0, 96],
					['drain', 'Release', 0, 1, ['Immediate', 'Drain']],
				],
			],
			[
				'Deployment',
				[
					['replicas', 'Minimum Pods', 1, 48],
					['maxPods', 'Maximum Pods', 1, 48],
					['target', 'Target load (%)', 50, 100],
					['image', 'Startup (h)', 1, 6],
				],
			],
			[
				'Schedule',
				[
					['extra', 'Extra nodes', 0, 24],
					['start', 'Day', 1, season.days],
					['duration', 'Days', 1, season.days],
					['lead', 'Lead (h)', 0, 72],
				],
			],
			[
				'Hardware',
				[
					['buy', 'Quantity', 0, 20],
					['big', 'Size', 0, 1, ['Small', 'Large']],
					['order', 'Order day', 1, season.days],
				],
			],
			[
				'Contracts',
				[
					['covered', 'Covered equivalents', 0, 24],
					['begin', 'First day', 1, season.days],
					['term', 'Term (days)', 30, 180],
					['renew', 'Renew', 0, 1, ['Off', 'On']],
				],
			],
		];
		return {
			title: season.days + ' days',
			brief:
				calendar.lesson +
				' ' +
				season.forecasts
					.map((f) => f.name + ' · ' + f.waves.map(([d, n]) => 'Day ' + d + ' → ' + n + ' hosts').join(' / '))
					.join(' · '),
			targets:
				'Service ' +
				(demand ? 'and delivery ' : '') +
				'≥ ' +
				season.service +
				'% · Cost ≤ ' +
				season.budget +
				' cr · Shortage ≤ 12 h',
			stations() {
				const cards: Station[] = [];
				if (demand)
					cards.push({
						name: 'Service line',
						detail: line.stages.join(' → ') || 'Connect a route from intake to records.',
						slots: [
							slot(
								'Append',
								services
									.filter((s) => !line.stages.includes(s))
									.map((s) => option(s, () => line.stages.push(s)))
									.concat(line.stages.length ? [option('Undo last', () => line.stages.pop())] : []),
							),
							setting(line, 'workers', 'Worker share (%)', range(10, 90)),
							setting(line, 'buffer', 'Buffer', [4, 8, 16, 32, 64]),
						],
					});
				for (const [name, fields] of groups) {
					const slots = fields
						.filter(([k]) => !calendar.policyFields || calendar.policyFields.includes(k))
						.map(([k, label, min, max, labels]) =>
							setting(p, k, label, k === 'term' ? [30, 90, 180] : range(min, max), labels),
						);
					if (slots.length)
						cards.push({
							name,
							detail: slots.map((s) => s.name + ' ' + s.choices.find((x) => x.active)?.label).join(' · '),
							slots,
						});
				}
				return cards;
			},
			measure() {
				if (p.minimum > p.maximum || p.replicas > p.maxPods) throw Error('Minimum capacity exceeds the limit.');
				const trial = portfolio(season, p, seed, demand ? servicePlan(demand, line) : undefined);
				trial.run.finish();
				const m = trial.metrics();
				const rows = [
					reading('Service (%)', m.service, season.service),
					reading('Cost (cr)', m.cost, season.budget, true),
					reading('Shortage (h)', m.longest, 12, true),
				];
				const evidence = trial.fleets.map((f, i) => {
					const ledger = f.report();
					rows.push(
						reading('Node starts', ledger.starts),
						reading('Contracts (cr)', ledger.contracts),
						reading('Unused coverage (cr)', ledger.unused),
						reading('Idle cost (cr)', ledger.idle),
					);
					if (f.flow) {
						const flow = f.flow.report();
						rows.push(
							reading('Delivered (%)', flow.delivered, season.service),
							reading('Rejected units', flow.rejected),
							reading('Expired units', flow.expired),
							reading('Pending units', flow.pending),
						);
					}
					return {
						title: season.forecasts[i].name,
						columns: ['Day', 'Demand', 'Ready', 'Pods', 'Unserved %', 'Cost'],
						rows: f.history.map((r) => [r.day, r.demand, r.ready, r.pods, r.missed, r.cost].map(String)),
					};
				});
				return { rows, passed: trial.passed(), evidence };
			},
		};
	}
	const b = carry && !c.separateBoards ? structuredClone(carry) : starterInstallation(c, goal);
	const mission = installedMission(goal, b),
		tools = workshopTools(goal, c.tier);
	let attempt: LiveAttempt | undefined;
	const timed = mission.mode === 'live';
	const label = (id: string) => b.nodes.find((n) => n.id === id)?.label + ' · ' + id;
	const fixedRoute = tools.length === 1 && tools[0] === 'db';
	return {
		title: mission.title,
		brief: mission.objective,
		installation: b,
		live: () => attempt,
		targets: mission.targets.map((t) => t.metric + (t.maximum ? ' ≤ ' : ' ≥ ') + t.threshold).join(' · '),
		stations() {
			if (attempt) {
				const a = attempt,
					s = a.migration.status();
				return [
					{
						name: s.phase,
						detail:
							a.run.time +
							' / ' +
							a.run.duration +
							' ms · ' +
							s.copied +
							' / ' +
							s.total +
							' copied · ' +
							s.pending +
							' pending',
						slots: [
							slot(
								'Advance',
								[500, 1000, 5000].map((ms) =>
									option('+' + ms + ' ms', () => a.run.advanceTo(Math.min(a.run.duration, a.run.time + ms))),
								),
							),
							slot(
								'Command',
								(['build', 'wire', 'copy', 'fast', 'catch', 'verify', 'switch'] as const).map((type) =>
									option(type, () => {
										if (!a.command({ type, id: a.spare, x: 512, y: 416 }))
											throw Error('Command unavailable at this stage.');
									}),
								),
							),
						],
					},
				];
			}
			const cards: Station[] = [];
			for (const n of b.nodes) {
				const slots = inspectorSettings(goal, c.tier, n, b).editable.map((f) =>
					slot(
						f.label,
						f.choices.map((v) => option(v.label, () => setInspectorField(n, f, v.value), v.value === f.value)),
						f.help,
					),
				);
				if (!timed) {
					const outputs = b.nodes.filter(
						(t) => t !== n && portsMatch(n.tool, t.tool) && (!fixedRoute || (n.tool === 'app' && t.tool === 'db')),
					);
					if (outputs.length)
						slots.push(
							slot(
								'Output cables',
								outputs.map((t) => {
									const cable = b.links.find(([a, z]) => a === n.id && z === t.id);
									return option(
										(cable ? 'Cut ' : 'Wire ') + label(t.id),
										() => {
											if (cable) b.links = b.links.filter((l) => l !== cable);
											else attach(b, n, t);
										},
										!!cable,
									);
								}),
							),
						);
					if (n.tool === 'app' && tools.includes('sqlite'))
						slots.push(
							slot('Local storage', [
								option('SQLite', () => installSqlite(n), !!n.modules?.some((m) => m.art === 'sqlite')),
							]),
						);
					if (n.tool !== 'fiber' && (!fixedRoute || n.tool === 'db'))
						slots.push(
							slot('Equipment', [
								option('Remove', () => {
									b.nodes = b.nodes.filter((t) => t !== n);
									b.links = b.links.filter(([a, z]) => a !== n.id && z !== n.id);
								}),
							]),
						);
				}
				const destinations = b.links.filter(([a]) => a === n.id).map(([, z]) => z);
				cards.push({
					name: label(n.id),
					detail:
						n.level +
						'×' +
						(destinations.length ? ' → ' + destinations.join(', ') : '') +
						(n.modules?.length ? ' · SQLite' : ''),
					slots,
				});
			}
			if (timed)
				cards.unshift({
					name: 'Live migration',
					detail: 'Advance in steps. Measure finishes the remaining time.',
					slots: [
						slot('Clock', [
							option('Ready', () => {
								attempt = new LiveAttempt(goal, b, seed);
							}),
						]),
					],
				});
			else
				cards.push({
					name: 'Install',
					detail: 'Choose equipment, then connect its inputs.',
					slots: [
						slot(
							'Add machine',
							tools
								.filter((t) => t !== 'sqlite' && t !== 'fiber')
								.map((t) =>
									option(equipment[t].name, () => {
										const point = nearestOpenTile(b, { x: 320, y: 365 });
										if (!point) throw Error('No free tile.');
										growDeckFor(b, point.x);
										const n = install(b, t, point.x, point.y);
										if (buildFromScratch(c)) initializeSettings(goal, c.tier, n, b);
									}),
								),
						),
					],
				});
			return cards;
		},
		measure() {
			if (timed && !attempt) throw Error('Select Ready to start the live workload.');
			if (attempt) {
				attempt.run.finish();
				return result(mission, score(installedMission(goal, attempt.board), attempt.run));
			}
			return result(mission, measure(mission, {}, seed));
		},
	};
}
