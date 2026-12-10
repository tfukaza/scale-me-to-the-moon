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
function promises(outcomes: Outcomes) {
	return {
		readers: { met: outcomes.served - outcomes.shopServed, offered: outcomes.web - outcomes.shopReads },
		authors: { met: outcomes.fresh, offered: outcomes.authors },
		shoppers: { met: outcomes.shopServed, offered: outcomes.shopReads },
		creators: { met: outcomes.timelyPreviews, offered: outcomes.uploads },
		visitors: { met: outcomes.accepted, offered: outcomes.clicks },
		advertisers: { met: outcomes.timelyClicks, offered: outcomes.clicks },
	};
}
export const qualificationWaves = 6;
const qualificationRules: Record<Cohort, { min: number; goal: number }> = {
	readers: { min: 600, goal: 50 },
	authors: { min: 12, goal: 75 },
	shoppers: { min: 600, goal: 50 },
	creators: { min: 12, goal: 80 },
	visitors: { min: 120, goal: 70 },
	advertisers: { min: 120, goal: 70 },
};
export function newQualification() {
	return { waves: [] as ReturnType<typeof promises>[], waveEligible: true, achieved: false };
}
export type Qualification = ReturnType<typeof newQualification>;
export function qualificationSnapshot(record: Qualification) {
	const rows = cohortKeys.map(key => {
		let met = 0, offered = 0;
		for (const wave of record.waves) {
			met += wave[key].met;
			offered += wave[key].offered;
		}
		const { min, goal } = qualificationRules[key];
		const percent = offered ? Math.min(100, 100 * met / offered) : null;
		return { key, label: cohortNames[key], met, offered, min, goal, percent,
			passed: offered >= min && percent !== null && percent >= goal };
	});
	return { rows, waves: record.waves.length, achieved: record.achieved };
}
export function finishQualificationWave(record: Qualification, outcomes: Outcomes, users: number) {
	if (record.waveEligible) {
		record.waves.push(promises(outcomes));
		if (record.waves.length > qualificationWaves) record.waves.shift();
		if (!record.achieved && users >= audienceGoal && record.waves.length === qualificationWaves
			&& qualificationSnapshot(record).rows.every(row => row.passed)) record.achieved = true;
	} else record.waves.length = 0;
	record.waveEligible = true;
}
export function grow(product: Product, outcomes: Outcomes) {
	const fraction = (done: number, requested: number) =>
		requested ? Math.min(1, done / requested) : 1;
	const sample = promises(outcomes);
	const rate = (key: Cohort) => fraction(sample[key].met, sample[key].offered);
	const results: Partial<Record<Cohort, number>> = {
		readers: rate('readers'),
		authors: rate('authors'),
	};
	if (product.live.shop) results.shoppers = rate('shoppers');
	if (product.live.video) results.creators = rate('creators');
	if (product.live.links) {
		results.visitors = rate('visitors');
		results.advertisers = rate('advertisers');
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
