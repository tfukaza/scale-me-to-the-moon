import { stackNames } from '../technologies';
import { offers, type Offer } from './topology';

import { databaseScenarios, winKey } from './field-db/scenarios';
import { exchangeWaves, exchangeWinKey } from './link-exchange';
import { accessScenarios, accessWinKey } from './access-scenarios';
import { surgeReadTarget } from './surges';
import { clickBudget, clickProfiles } from './clickstream';

import { standaloneTierAvailable } from '../campaign/availability';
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
	'watch-party': { difficulty: 'Junior', goals: webGoals },
	'transit-alerts': { difficulty: 'Senior', goals: [
		{ id: 'read', label: 'Deliver current alerts within 200 ms', detail: 'Meet the freshness and deadline promise for 95% of reads.' },
		{ id: 'author', label: 'Return both confirmed dispatch updates' }, webGoals[2]] },
	'wide-surge': { difficulty: 'Junior', goals: [
		{ id: 'read', label: 'Serve product pages within 200 ms', detail: 'Serve 95% of page views within 200 ms through the midnight rush.' },
		{ id: 'author', label: 'Return the latest merchant edit', detail: 'Merchants must see the price they just saved.' }, webGoals[2]] },
	doorbusters: { difficulty: 'Junior', goals: [
		{ id: 'read', label: 'Serve the doorbuster pages within 200 ms', detail: 'Serve 95% of page views within 200 ms while everyone opens the same twelve deals.' },
		{ id: 'author', label: 'Return the latest merchant edit', detail: 'Merchants must see the price they just saved.' }, webGoals[2]] },
	'market-day': { difficulty: 'New Grad', goals: accessGoals },
	'auction-night': { difficulty: 'Junior', goals: [] },
	'the-night-shift': { difficulty: 'New Grad', goals: accessGoals },
	'last-seat': { difficulty: 'New Grad', goals: [] },
	'chat-catch-up': { difficulty: 'Junior', goals: [] },
	'members-preview': { difficulty: 'Senior', goals: accessGoals },
	'checkout-retries': { difficulty: 'Senior', goals: [] },
	relay: { difficulty: 'Senior', goals: [...webGoals, { id: 'coverage', label: 'Qualify across app-server outage targets and onset times' }] },
	archive: { difficulty: 'Senior', goals: [{ id: 'read', label: 'Deliver fresh public replies within 200 ms', detail: 'Meet the 95% target over the surge and during the incident.' }, ...webGoals.slice(1), { id: 'coverage', label: 'Qualify across storage slowdown targets and onset times' }] },
	'link-exchange': { difficulty: 'Staff', goals: exchangeWaves.map((wave, i) => ({ id: String(i + 1), label: wave.name, detail: wave.request })) },
	clickstream: { difficulty: 'Staff', goals: clickProfiles.map(profile => ({ id: profile.id, label: profile.name, detail: 'Meet the redirect, reporting, and lease promises with the same pipeline.' })) },
};

/** Three notification waves with room for the waiting queries to clear between them. */
const midnightRush = { seconds: 1, multiplier: 1.34, offsets: [0, 11, 22] };
const merchantOffers = new Set(['catalog', 'wide-surge', 'doorbusters']);
/** Opening and two waves of booking reminders. */
const bookingRush = { seconds: 1, multiplier: 1.3, offsets: [0, 11, 22] };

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
	{ id: 'wide-surge', number: '17', name: 'Midnight Drop', client: 'Lumen Outfitters',
		description: 'At midnight 6,000 products go on sale and shoppers browse everywhere at once. Keep up with about 102 page views per second, with three waves of sale notifications.',
		mix: 'Shoppers spread across 6,000 products, so few pages repeat.', peak: 102, hot: 0.02, keys: 6000,
		budget: 65, reward: 420, rush: midnightRush, audience: 'shop' },
	{ id: 'doorbusters', number: '18', name: 'Doorbusters', client: 'Lumen Outfitters',
		description: 'Twelve doorbuster deals go live and nearly every shopper opens the same few pages. Keep up with about 200 page views per second.',
		mix: 'Nearly every shopper opens one of twelve deal pages.', peak: 200, hot: 0.3, keys: 12,
		budget: 70, reward: 480, rush: midnightRush, audience: 'shop' },
];

/**
 * Offers that only run inside a campaign chapter, keyed by workload id. They share the factory engine but
 * have no standalone menu entry.
 */
export const chapterOffers: Readonly<Record<string, Offer>> = {
	'connection-pool': { id: 'flash-sale', number: '02', name: 'Flash sale', client: 'Orbit Supply',
		description: 'A noon notification offers 20% off everything, and shoppers all tap it in the same second.',
		mix: 'Shoppers spread across 1,600 products.', peak: 105, hot: 0.04, keys: 1600, budget: 50, reward: 0,
		rush: { seconds: 1, multiplier: 1.4 } },
	'oncall-alert': { id: 'oncall-alert', number: '19', name: 'The 7 a.m. alert', client: 'Pulse Fitness',
		description: 'Class booking opens at 7 a.m. and members open the schedule at once. Keep up with about 100 page views per second.',
		mix: 'Members spread across 3,000 classes, so few pages repeat.', peak: 100, hot: 0.02, keys: 3000,
		budget: 50, reward: 0, rush: bookingRush },
	'oncall-sale': { id: 'oncall-sale', number: '20', name: 'Saturday sale', client: 'Pulse Fitness',
		description: 'A half-price Saturday sale brings far more members to the schedule. Keep up with about 160 page views per second.',
		mix: 'Members spread across 3,000 classes, so few pages repeat.', peak: 160, hot: 0.02, keys: 3000,
		budget: 70, reward: 0, rush: bookingRush },
};

type ScenarioEntry = Omit<MenuScenario, keyof ScenarioLesson>;
const entries: ScenarioEntry[] = [
	...factoryOffers.map(offer => ({
		stack: ['Node.js', 'PostgreSQL', 'Redis', ...(offer.hazard ? ['NGINX'] : [])],
		winCondition: `Answer ${surgeReadTarget}% of reads within 200 ms${offer.requireFreshReads ? ' with the latest edition' : ''}${offer.hazard ? ', including during each incident' : ''}. ${merchantOffers.has(offer.id) ? 'Merchants' : offer.id === 'transit-alerts' ? 'Dispatchers' : 'Authors'} see both confirmed edits. Spend at most $${offer.budget}/hr.`,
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
	return scenario && standaloneTierAvailable(scenario.difficulty);
});
