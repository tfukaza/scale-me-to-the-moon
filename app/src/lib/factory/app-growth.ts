export const services = {
	feed: 'Feed',
	shop: 'Marketplace',
	video: 'Video',
	links: 'Links',
} as const;
export type Service = keyof typeof services;
export const audienceGoal = 10000;
export const cohortNames = {
	readers: 'Feed readers',
	authors: 'Authors',
	shoppers: 'Shoppers',
	creators: 'Video creators',
	visitors: 'Link visitors',
	advertisers: 'Advertisers',
} as const;
export type Cohort = keyof typeof cohortNames;
export const cohortKeys = Object.keys(cohortNames) as Cohort[];
const initialMood = () => ({
	score: 80,
	atRisk: false,
	history: [] as number[],
	lastOutcome: null as number | null,
});
export const newCohorts = () => ({
	readers: initialMood(),
	authors: initialMood(),
	shoppers: initialMood(),
	creators: initialMood(),
	visitors: initialMood(),
	advertisers: initialMood(),
});
export const newProduct = (established = false) => ({
	name: 'Moonbase',
	cohorts: newCohorts(),
	users: 250,
	change: 0,
	live: { feed: true, shop: established, video: established, links: established },
	achieved: false,
});
export type Product = ReturnType<typeof newProduct>;
interface Outcomes {
	web: number;
	shopReads: number;
	shopServed: number;
	timelyClicks: number;
	timelyPreviews: number;
	served: number;
	clicks: number;
	accepted: number;
	counted: number;
	uploads: number;
	previews: number;
	authors: number;
	fresh: number;
}
export function grow(product: Product, outcomes: Outcomes) {
	const fraction = (done: number, requested: number) =>
		requested ? Math.min(1, done / requested) : 1;
	const results: Partial<Record<Cohort, number>> = {
		readers: fraction(outcomes.served - outcomes.shopServed, outcomes.web - outcomes.shopReads),
		authors: fraction(outcomes.fresh, outcomes.authors),
	};
	if (product.live.shop) results.shoppers = fraction(outcomes.shopServed, outcomes.shopReads);
	if (product.live.video) results.creators = fraction(outcomes.timelyPreviews, outcomes.uploads);
	if (product.live.links) {
		results.visitors = fraction(outcomes.accepted, outcomes.clicks);
		results.advertisers = fraction(outcomes.timelyClicks, outcomes.clicks);
	}
	let satisfaction = 0,
		active = 0;
	for (const key of cohortKeys) {
		const outcome = results[key];
		if (outcome === undefined) continue;
		const mood = product.cohorts[key],
			target = outcome * 100;
		mood.lastOutcome = Math.round(target);
		mood.score = Math.round(
			mood.score + (target - mood.score) * (target < mood.score ? 0.55 : 0.22),
		);
		if (mood.score <= 40) mood.atRisk = true;
		else if (mood.score >= 70) mood.atRisk = false;
		mood.history.push(mood.score);
		if (mood.history.length > 8) mood.history.shift();
		satisfaction += (0.7 * outcome + (0.3 * mood.score) / 100) * (mood.atRisk ? 0.65 : 1);
		active++;
	}
	const reliability = satisfaction / active;
	const live = Object.values(product.live).filter(Boolean).length;
	const gained = Math.round((45 + product.users * 0.09) * live * reliability);
	const lost = Math.round(product.users * 0.45 * (1 - reliability));
	const users = Math.min(100000000, Math.max(25, product.users + gained - lost));
	product.change = users - product.users;
	product.users = users;
	product.achieved ||= live === 4 && users >= audienceGoal;
}
