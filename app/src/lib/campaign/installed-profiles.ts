import { transactionContracts } from './depth-transactions/contracts';
import { jobTiming } from '../game/pace';
import type { Offer } from '../factory/topology';
import { chapterOffers, scenarioById } from '../factory/scenario-menu';
import { drills, type Drill } from '../redundancy/scenarios';
import { rankChapters } from './rank-chapters';
import { chapterLocation } from './chapters';
import { isLabWorkload } from './lab-profiles';
import { bindBoard, boardBindings } from './scenario-bindings';
import { liveOutagePlan } from './junior-run';
import type { Installation } from './equipment';
import type { Experiment } from './experiment';
import { batches, JobNetwork } from './job-network';
import { EventDelivery, streams } from './event-delivery';
import { clickstreamPlan, clickstreamTargets, linkExchangePlan, linkExchangeTargets } from './rank-contracts';
import { commitBinding, factoryPlan, ingressPlan, receiverPlan, recipePlan, redundancyPlan, webBoard } from './installed-systems';
import { type Mission, type Settings, type Target, type Tier } from './runtime';
import { startSimulation, type SimulationProfile } from './simulation-profile';
import { recipeById } from './workshop-design';
import { videoActs } from './video-acts';
import { videoPlan } from './video-plan';
import { renderActs } from './render-acts';
import { renderPlan } from './render-plan';
import { variantSettings, workloadVariants, type WorkloadVariant } from './workload-variants';

interface InstalledInputs {
	readonly board: Installation;
	readonly settings: Settings;
	readonly variant?: string;
}
interface InstalledProfile extends SimulationProfile<InstalledInputs> {
	readonly goal: Omit<Mission, 'start'>;
	readonly variant?: WorkloadVariant;
}
type Prepare = InstalledProfile['prepare'];

const profiles = new Map<string, InstalledProfile>();
export const installedProfiles: ReadonlyMap<string, InstalledProfile> = profiles;

function register(goal: InstalledProfile['goal'], prepare: Prepare, variant?: WorkloadVariant) {
	if (profiles.has(goal.id)) throw new Error('Duplicate campaign simulation profile ' + goal.id);
	if (!goal.targets.length) throw new Error('No targets for campaign profile ' + goal.id);
	if (variant && (!variant.choices.includes(variant.graded) || new Set(variant.choices).size !== variant.choices.length))
		throw new Error('Invalid workload variants for ' + goal.id);
	profiles.set(goal.id, { goal, prepare, variant });
}

const webOffers: Readonly<Partial<Record<string, string>>> = { 'redis-hot-key': 'blog', 'primary-capacity': 'catalog' };
const batchTitles: Readonly<Partial<Record<string, string>>> = {
	'worker-capacity': 'Festival opening',
	'private-render': 'Private delivery',
	'priority-fairness': 'Urgent dispatch',
	'keyed-order': 'Ship in order',
	'idempotent-writes': 'Lost receipt',
};
const installedObjectives: Readonly<Partial<Record<string, string>>> = {
	'embedded-store': 'Save a visitor’s signature and read it back. Run the guestbook on a single host.',
	'connection-pool': 'Serve 95% of product pages within 200 ms through the noon flash-sale rush. Merchants see both confirmed edits. Spend at most $' + chapterOffers['connection-pool'].budget + '/hr.',
	'oncall-alert': 'Serve 95% of class pages within 200 ms through the 7 a.m. booking rush. Instructors see both confirmed edits. Spend at most $' + chapterOffers['oncall-alert'].budget + '/hr.',
	'oncall-sale': 'Serve 95% of class pages within 200 ms through the Saturday sale. Instructors see both confirmed edits. Spend at most $' + chapterOffers['oncall-sale'].budget + '/hr.',
	'cache-eviction': 'Get at least two cache hits in the featured-last reading pattern for at most $10/hr of Redis. Compare the archive-last pattern before choosing your design.',
};
const goalOverrides: Readonly<Partial<Record<string, { gradingVersion?: number; targets?: readonly Target[]; extraTargets?: readonly Target[] }>>> = {
	// Version 3 grades the flash sale on the factory engine instead of a 16-query burst.
	'connection-pool': { gradingVersion: 3 },
	'cache-eviction': { gradingVersion: 2, targets: [
		{ metric: 'Cache hits', threshold: 2 },
		{ metric: 'Redis lease ($/hr)', threshold: 10, maximum: true },
	] },
	'redis-hot-key': { extraTargets: [{ metric: 'Stale public replies', threshold: 200, maximum: true }] },
	// Version 2 sends each scan across the installed floor. Grades are unchanged; the reply times in the evidence moved by a few ms.
	'edge-ticket': { gradingVersion: 2 },
	'edge-cdn': { gradingVersion: 2 },
};
const recipeOverrides: Readonly<Partial<Record<string, (recipe: Experiment) => Prepare>>> = {
	'ingress-rate-limit': recipe => ({ board }) => ingressPlan(recipe, board),
	'remote-commit': recipe => ({ board }, seed) => receiverPlan(recipe, board, seed, commitBinding),
};
const batchObservations = ['Jobs offered', 'Jobs finished', 'Worker utilization (%)', 'Installed lease ($/hr)'];

function recipeGoal(recipe: Experiment) {
	const override = goalOverrides[recipe.id];
	const gradingVersion = override?.gradingVersion ?? 1;
	return {
		id: recipe.id, title: recipe.title, tier: recipe.tier, stack: recipe.stack, dials: [],
		objective: installedObjectives[recipe.id] ?? recipe.objective,
		targets: override?.targets ?? [...recipe.targets, ...(override?.extraTargets ?? [])],
		observations: recipe.observations,
		gradingVersion, measurementVersion: gradingVersion,
	};
}

function offerTargets(offer: Offer, additional: readonly Target[] = []): Target[] {
	return [
		{ metric: 'Timely reads (%)', threshold: 95 },
		{ metric: 'Fresh author rereads', threshold: 2 },
		{ metric: 'Installed lease ($/hr)', threshold: offer.budget, maximum: true },
		...additional,
		...(offer.hazard ? [{ metric: 'Qualified fault cases (%)', threshold: 100 }] : []),
	];
}

function registerOffer(id: string, offerId: string) {
	const entry = scenarioById.get(offerId);
	if (!entry?.offer) throw new Error('Unknown factory offer ' + offerId);
	registerFactoryOffer(id, entry.offer, entry.difficulty, entry.winCondition);
}

/** Grades a workload by replaying a factory offer against the installed board. */
function registerFactoryOffer(id: string, offer: Offer, tier: Tier, objective: string) {
	const recipe = recipeById.get(id);
	const gradingVersion = goalOverrides[id]?.gradingVersion ?? 1;
	register({
		id, title: offer.name, tier: recipe?.tier ?? tier, stack: recipe?.stack ?? [], dials: [],
		objective: installedObjectives[id] ?? objective,
		targets: offerTargets(offer, goalOverrides[id]?.extraTargets), observations: recipe?.observations,
		gradingVersion, measurementVersion: gradingVersion,
	}, ({ board }, seed) => factoryPlan(offer, board, seed));
}

const drillBindings: Readonly<Partial<Record<string, (drill: Drill, board: Installation, seed: number) => ReturnType<Prepare>>>> = {
	'lose-an-app': liveOutagePlan,
	'survivor-capacity': liveOutagePlan,
};

function registerDrill(source: Drill) {
	const drill = source.id === 'survivor-capacity' ? { ...source, budget: 60, title: 'Sales open',
		objective: 'Ticket sales open and the seat map gets 120 lookups per second. Whichever Node.js is offline, at least 90% of fans must get it within 200 ms, during the outage and across the run. The whole installation may cost at most $60 per hour.',
	} : source.id === 'lose-an-app' ? { ...source, title: 'Maintenance night',
		objective: 'Nova Box Office’s seat map gets 32 lookups per second, and tonight Node.js goes offline for maintenance. Whichever app is offline, at least 90% of fans must get the seat map within 200 ms, during the outage and across the run.',
	} : source;
	const targets = [
		{ metric: 'Qualified fault cases (%)', threshold: 100 },
		...(drill.budget === undefined ? [] : [{ metric: 'Installed lease ($/hr)', threshold: drill.budget, maximum: true }]),
	];
	register({
		id: drill.id, title: drill.title, tier: drill.tier, stack: [], dials: [], objective: drill.objective, targets,
		gradingVersion: 1, measurementVersion: 1,
		observations: isLabWorkload(drill.id) ? ['Worst-case timely reads (%)', 'Worst-case reads offered', 'Installed lease ($/hr)'] : undefined,
	}, ({ board }, seed) => (drillBindings[drill.id] ?? redundancyPlan)(drill, board, seed));
}

const rankContracts = {
	clickstream: { targets: clickstreamTargets, prepare: clickstreamPlan },
	'link-exchange': { targets: linkExchangeTargets, prepare: linkExchangePlan },
};
for (const [id, contract] of Object.entries(rankContracts)) {
	const scenario = scenarioById.get(id);
	if (!scenario) throw new Error('Missing catalog entry for ' + id);
	register({
		id, title: scenario.name, tier: scenario.difficulty, objective: scenario.winCondition, stack: scenario.stack,
		dials: [], targets: contract.targets,
	}, ({ board }, seed) => contract.prepare(board, seed));
}

for (const recipe of recipeById.values()) {
	const { id } = recipe;
	if (profiles.has(id)) continue;
	const goal = recipeGoal(recipe);
	const transaction = transactionContracts[id];
	if (transaction) {
		register({ ...goal, title: transaction.title, objective: transaction.objective, targets: transaction.targets,
			observations: transaction.observations }, ({ board }) => transaction.prepare(board));
		continue;
	}
	const chapterOffer = chapterOffers[id];
	if (chapterOffer) {
		registerFactoryOffer(id, chapterOffer, recipe.tier, chapterOffer.description);
		continue;
	}
	const boardBinding = boardBindings[id];
	const batch = batches[id];
	const stream = streams[id];
	const offerId = webOffers[id] ?? id;
	if (boardBinding) {
		const variant = workloadVariants[id];
		register(goal, ({ board, variant: choice }) => recipePlan(recipe,
			bindBoard(boardBinding, recipe, board, webBoard(board), variantSettings(variant, choice))), variant);
	} else if (batch) {
		register({ ...goal, title: batchTitles[id] ?? id, objective: batch.brief, targets: batch.targets, observations: batchObservations },
			({ board }) => ({ model: new JobNetwork(board, batch), interval: 250, duration: batch.end * 1000 + 250, pace: jobTiming.pace }));
	} else if (stream) {
		register({ ...goal, objective: stream.brief, targets: stream.targets },
			({ board }) => ({ model: new EventDelivery(board, stream), interval: 1000, duration: (stream.end + 1) * 1000, pace: jobTiming.pace }));
	} else if (scenarioById.get(offerId)?.offer) {
		registerOffer(id, offerId);
	} else {
		register(goal, recipeOverrides[id]?.(recipe) ?? (({ board }, seed) => receiverPlan(recipe, board, seed)));
	}
}

for (const drill of drills) if (!profiles.has(drill.id)) registerDrill(drill);
// Senior capstone acts run their own traffic classes on the factory engine.
for (const act of videoActs)
	register({
		id: act.id, title: act.title, tier: 'Senior', stack: act.stack, dials: [], objective: act.objective,
		targets: act.targets, observations: act.observations, gradingVersion: 1, measurementVersion: 1,
	}, ({ board }, seed) => videoPlan(act, board, seed));
// The render farm's goals run their finals and previews as job classes on the factory engine.
for (const act of renderActs)
	register({
		id: act.id, title: act.title, tier: 'Junior', stack: act.stack, dials: [], objective: act.objective,
		targets: act.targets, observations: act.observations, gradingVersion: 1, measurementVersion: 1,
	}, ({ board }, seed) => renderPlan(act, board, seed));
// Campaign-only offers without a recipe take their rank from their chapter.
for (const [id, offer] of Object.entries(chapterOffers)) {
	const tier = chapterLocation(id)?.chapter.tier;
	if (tier && !profiles.has(id)) registerFactoryOffer(id, offer, tier, offer.description);
}
for (const [id, entry] of scenarioById) if (entry.offer && !profiles.has(id)) registerOffer(id, id);

function registerCombined(
	goal: Omit<InstalledProfile['goal'], 'targets'>,
	children: readonly { label: string; workload: string }[],
) {
	const cases = children.map(({ label, workload }) => ({ label, profile: requireInstalledProfile(workload) }));
	const targets = cases.flatMap(({ label, profile }) => profile.goal.targets.map(target => ({
		...target, metric: label + ' · ' + target.metric,
	})));
	register({ ...goal, targets }, (inputs, seed) => {
		const runs = cases.map(({ label, profile }) => ({
			label, targets: profile.goal.targets, run: startSimulation(profile, inputs, seed),
		}));
		const interval = runs[0].run.interval;
		if (runs.some(({ run }) => run.interval !== interval)) throw new Error('Run intervals differ for ' + goal.id);
		return {
			model: {
				// The cases play side by side; a shorter one stops at its own end.
				advanceTo(ms) {
					for (const { run } of runs) run.advanceTo(Math.min(ms, run.duration));
				},
				metrics() {
					return Object.fromEntries(runs.flatMap(({ label, run, targets }) => {
						const snapshot = run.snapshot();
						return targets.map(({ metric }) => [label + ' · ' + metric, snapshot[metric]]);
					}));
				},
			},
			interval, duration: Math.max(...runs.map(({ run }) => run.duration)),
		};
	});
}

registerCombined({
	id: 'fleet-planning', title: 'Plan the serving fleet', tier: 'Junior', stack: [], dials: [],
	objective: 'Serve 95% of requests within 200 ms during both the opening rush and steady traffic. Meet each lease budget with the same fleet.',
}, [
	{ label: 'Opening rush', workload: 'warm-capacity' },
	{ label: 'Steady traffic', workload: 'reserved-capacity' },
]);

export function requireInstalledProfile(id: string): InstalledProfile {
	const profile = profiles.get(id);
	if (!profile) throw new Error('Unknown campaign simulation profile ' + id);
	return profile;
}

for (const id of Object.keys(boardBindings)) {
	if (!recipeById.has(id)) throw new Error('Unknown board binding ' + id);
}
for (const id of Object.keys(workloadVariants)) {
	if (!requireInstalledProfile(id).variant) throw new Error('Missing workload variants for ' + id);
}
export const allChapterGoals = (['New Grad', 'Junior', 'Senior', 'Staff'] as const).flatMap(rankChapters);
for (const chapter of allChapterGoals)
	for (const id of chapter.workloads) requireInstalledProfile(id);
