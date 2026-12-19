import { type Offer } from './topology';

import { databaseScenarios } from './field-db/scenarios';
import { exchangeWaves } from './link-exchange';
import { clickProfiles } from './clickstream';
import type { Tier } from '../campaign/runtime';
type Difficulty = Tier;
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
// Standalone contracts can use different terms from the demonstrations on Everything Floor.
for (const definition of databaseScenarios) {
	lessons[definition.id].goals = definition.waves.map((wave, i) => ({ id: String(i + 1), label: wave.name, detail: wave.objective }));
}
