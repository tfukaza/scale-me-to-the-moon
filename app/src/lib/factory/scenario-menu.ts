import { stackNames } from '../technologies';
import { offers, type Offer } from './topology';

import { databaseScenarios, winKey } from './field-db/scenarios';
import { exchangeWaves, exchangeWinKey } from './link-exchange';
import { accessScenarios, accessWinKey } from './access-scenarios';
import { surgeReadTarget } from './surges';
import { clickBudget, clickProfiles } from './clickstream';

import { tierAvailable } from '../campaign/availability';
import type { Tier } from '../campaign/runtime';
export { difficulties } from '../campaign/availability';
export type Difficulty = Tier;
export interface ScenarioGoal {
	id: string;
	label: string;
	detail?: string;
}
export interface GoalProgress {
	active?: string;
	passed?: readonly string[];
	missed?: readonly string[];
}
interface ScenarioLesson {
	difficulty: Difficulty;
	goals: readonly ScenarioGoal[];
}

export interface MenuScenario extends ScenarioLesson {
	description: string;
	winCondition: string;
	stack: readonly string[];
	id: string;
	number: string;
	name: string;
	client: string;
	offer?: Offer;
	href?: string;
	advanced?: { completionKey: string; promises: [string, string][] };
}

export type ScenarioSelection = Pick<MenuScenario, 'id' | 'name' | 'description' | 'difficulty' | 'stack' | 'href' | 'offer'> &
	Partial<Pick<MenuScenario, 'client' | 'winCondition'>>;
export type ScenarioBrief = ScenarioSelection & Pick<MenuScenario, 'goals'>;

const webGoals: ScenarioGoal[] = [
	{ id: 'read', label: 'Meet the public read deadline', detail: 'Serve 95% of public reads within 200 ms.' },
	{ id: 'author', label: 'Return the latest author edit', detail: 'Authors must see the version they just saved.' },
	{ id: 'lease', label: 'Stay within the lease limit' },
];
const accessGoals: ScenarioGoal[] = [
	{ id: 'requests', label: 'Meet every request’s access promise' },
	{ id: 'policy', label: 'Pass a replay with the final policy' },
];
const lessons: Record<string, ScenarioLesson> = {
	blog: { difficulty: 'New Grad', goals: webGoals },
	catalog: { difficulty: 'New Grad', goals: [webGoals[0],
		{ id: 'author', label: 'Return the latest merchant edit', detail: 'Merchants must see the price they just saved.' }, webGoals[2]] },
	video: { difficulty: 'New Grad', goals: [
		{ id: 'opening', label: 'Deliver all eight previews by six seconds' },
		{ id: 'lease', label: 'Stay within the $24/hr worker lease' },
		{ id: 'hd', label: 'Finish the HD renditions', detail: 'Optional · continue the batch after opening.' }] },
	'watch-party': { difficulty: 'New Grad', goals: webGoals },
	'transit-alerts': { difficulty: 'New Grad', goals: [
		{ id: 'read', label: 'Deliver current alerts within 200 ms', detail: 'Meet the freshness and deadline promise for 95% of reads.' },
		{ id: 'author', label: 'Return both confirmed dispatch updates' }, webGoals[2]] },
	'market-day': { difficulty: 'Junior', goals: accessGoals },
	'auction-night': { difficulty: 'Junior', goals: [] },
	'the-night-shift': { difficulty: 'Mid-level', goals: accessGoals },
	'last-seat': { difficulty: 'Mid-level', goals: [] },
	'chat-catch-up': { difficulty: 'Mid-level', goals: [] },
	'members-preview': { difficulty: 'Senior', goals: accessGoals },
	'checkout-retries': { difficulty: 'Senior', goals: [] },
	relay: { difficulty: 'Senior', goals: [...webGoals, { id: 'coverage', label: 'Qualify across app-server outage targets and onset times' }] },
	archive: { difficulty: 'Senior', goals: [{ id: 'read', label: 'Deliver fresh public replies within 200 ms', detail: 'Meet the 95% target over the surge and during the incident.' }, ...webGoals.slice(1), { id: 'coverage', label: 'Qualify across storage slowdown targets and onset times' }] },
	'link-exchange': { difficulty: 'Staff', goals: exchangeWaves.map((wave, i) => ({ id: String(i + 1), label: wave.name, detail: wave.request })) },
	clickstream: { difficulty: 'Staff', goals: clickProfiles.map(profile => ({ id: profile.id, label: profile.name, detail: 'Meet the redirect, reporting, and lease promises with the same pipeline.' })) },
};

// Standalone contracts can use different terms from the demonstrations on Everything Floor.
const factoryOffers: Offer[] = [
	...offers.map(offer => offer.id === 'blog' ? { ...offer, budget: 36 } : offer),
	{ id: 'watch-party', number: '15', name: 'Watch Party', client: 'Lunar Sports',
		description: 'Fans open the same live broadcast page at kickoff. Keep up with about 156 reads per second.',
		mix: 'Most fans request the same page at kickoff.', peak: 156, hot: 0.9, keys: 350,
		budget: 42, reward: 360, sharedPublication: true },
	{ id: 'transit-alerts', number: '16', name: 'Transit Alerts', client: 'Moon Transit',
		description: 'Riders keep checking the status page while dispatch posts two service updates.',
		mix: 'Most riders check the shared status page.', peak: 117, hot: 0.93, keys: 180,
		budget: 36, reward: 400, requireFreshReads: true },
];

type ScenarioEntry = Omit<MenuScenario, keyof ScenarioLesson>;
const entries: ScenarioEntry[] = [
	...factoryOffers.map(offer => ({
		stack: ['Node.js', 'PostgreSQL', 'Redis', ...(offer.hazard ? ['NGINX'] : [])],
		winCondition: `Answer ${surgeReadTarget}% of reads within 200 ms${offer.requireFreshReads ? ' with the latest edition' : ''}${offer.hazard ? ', including during each incident' : ''}. ${offer.id === 'catalog' ? 'Merchants' : offer.id === 'transit-alerts' ? 'Dispatchers' : 'Authors'} see both confirmed edits. Spend at most $${offer.budget}/hr.`,
		id: offer.id, number: offer.number, name: offer.name, client: offer.client, description: offer.description, offer })),
	{ stack: ['FFmpeg'], description: 'Schedule film previews and HD renders for a festival opening.', winCondition: 'Have all eight film previews ready in six seconds for at most $24/hr.', id: 'video', number: '03', name: 'Premiere night', client: 'Moonlight Festival', href: '/video' as const },
	{ stack: ['RabbitMQ', 'ClickHouse'], description: 'Keep ad redirects fast and count clicks through traffic spikes and a reporting outage.', winCondition: `In all eight tests, redirect 99% within 200 ms and count 99% of clicks by 60 s for at most $${clickBudget}/hr.`, id: 'clickstream', number: '06', name: 'Clickstream relay', client: 'Apogee Ads', href: '/clickstream' as const },
	{ stack: ['Node.js', 'DynamoDB', 'PostgreSQL'], description: 'Grow a short-link service from its first redirect to a major publisher’s launch.', winCondition: 'Clear three waves. Return the correct result within 200 ms for 95% of each request type.', id: 'link-exchange', number: '07', name: 'The Link Exchange', client: 'Launch Desk', href: '/link-exchange', advanced: {
		completionKey: exchangeWinKey,
		promises: [['Redirects, publishes & creator pages', '95% within 200 ms'], ['Creator pages', 'Latest 10 links, in order'], ['Bonus lease target', '$15/hr or less']] as [string, string][],
	} },
	...databaseScenarios.map(({ id, number, name, client, description, promise, engine }): ScenarioEntry => ({
		stack: ['Node.js', stackNames[engine ?? 'postgresql']],
		winCondition: promise + ' Clear both waves with correct records and 95% of each request type within 200 ms.',
		id, number, name, client, description, href: '/database/' + id, advanced: { completionKey: winKey(id),
			promises: [['Correctness', promise], ['Each request class', '95% within 200 ms']] },
	})),
	...accessScenarios.map(({ id, number, name, client, description, promise }): ScenarioEntry => ({
		stack: ['Node.js', 'PostgreSQL', ...(id === 'members-preview' ? ['Redis'] : [])],
		winCondition: promise + ' Pass every request with one policy.',
		id, number, name, client, description, href: '/access/' + id,
		advanced: { completionKey: accessWinKey(id), promises: [['Access', promise]] },
	})),
];
for (const definition of databaseScenarios) {
	lessons[definition.id].goals = definition.waves.map((wave, i) => ({ id: String(i + 1), label: wave.name, detail: wave.objective }));
}

export const menuScenarios: MenuScenario[] = Object.keys(lessons).map(id => ({
	...entries.find(entry => entry.id === id)!,
	...lessons[id],
}));
export const scenarioById = new Map(menuScenarios.map(scenario => [scenario.id, scenario]));

export const newGradHints: Partial<Record<string, string>> = {
	blog: 'Compare the primary queue and cache misses. Keep a direct path to the primary for publishing.',
	catalog: 'Check the primary queue and cache misses. With readers spread across many products, more primary capacity may help.',
	'watch-party': 'Check the app queue. Larger app capacity or a load balancer wired to multiple apps spreads the work.',
	'transit-alerts': 'Compare the timely and current reply counts. A shorter cache lifetime refreshes alerts sooner and increases origin work.',
};

export const playableOffers = factoryOffers.filter(offer => {
	const scenario = scenarioById.get(offer.id);
	return scenario && tierAvailable(scenario.difficulty);
});
