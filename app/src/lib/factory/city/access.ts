import { evaluateAccess, type AccessDecision, type AccessIdentity, type AccessRule } from '../../game/resources/policy';

export const cityAccessJobs = {
	price: { label: 'Edit catalog price', rule: 'merchant-owner' },
	preview: { label: 'Open member preview', rule: 'member' },
	report: { label: 'Read private reporting data', rule: 'report-worker' },
} as const satisfies Record<string, { label: string; rule: AccessRule }>;

export const cityListings = {
	'crater-map': { label: 'Crater map', ownerId: 'market-north', price: 25 },
	'moon-poster': { label: 'Moon poster', ownerId: 'market-south', price: 20 },
} as const;
export type CityListing = keyof typeof cityListings;
export type Catalog = Record<CityListing, { ownerId: string; price: number }>;
export function newCatalog(): Catalog {
	return {
		'crater-map': { ownerId: cityListings['crater-map'].ownerId, price: cityListings['crater-map'].price },
		'moon-poster': { ownerId: cityListings['moon-poster'].ownerId, price: cityListings['moon-poster'].price },
	};
}

export type CityAccessJob = keyof typeof cityAccessJobs;
export const cityActors = {
	owner: { label: 'North Market merchant', id: 'market-north', roles: ['merchant'], authentication: 'authenticated' },
	merchant: { label: 'South Market merchant', id: 'market-south', roles: ['merchant'], authentication: 'authenticated' },
	member: { label: 'Active member', id: 'reader-1', roles: ['member'], authentication: 'authenticated' },
	creator: { label: 'Premiere creator', id: 'creator-1', roles: ['creator', 'member'], authentication: 'authenticated' },
	expired: { label: 'Member with expired session', id: 'reader-1', roles: ['member'], authentication: 'expired' },
	guest: { label: 'Signed-out visitor', id: 'visitor-1', roles: [], authentication: 'anonymous' },
	reporter: { label: 'Reporting worker', id: 'report-1', roles: ['report-worker'], authentication: 'authenticated' },
} as const satisfies Record<string, AccessIdentity & { label: string }>;

export type CityActor = keyof typeof cityActors;
export type CityAccessImpact = 'price-change' | 'protected-read';
export type CityAccessOutcome = 'allowed' | 'correct-refusal' | 'wrong-refusal' | 'unavailable' | 'violation';
export interface CityAccessCheck {
	job: CityAccessJob;
	actor: CityActor;
	listing?: CityListing;
	ownerId?: string;
	node?: string;
	rule?: AccessRule;
	decision?: AccessDecision;
	impact?: CityAccessImpact;
	violation?: boolean;
}
export interface CityAccessResult extends CityAccessCheck {
	id: number;
	outcome: CityAccessOutcome;
	replied: boolean | null;
}
export const privatePreview = 'Private frame 01 · Mare Imbrium premiere';
export const guestPreview = 'Public release page · Sign in for the unreleased video';
export const cityAccessChoices: Record<CityAccessJob, readonly AccessRule[]> = {
	price: ['merchant-owner', 'merchant', 'authenticated', 'deny'],
	preview: ['member', 'authenticated', 'any', 'deny'],
	report: ['report-worker', 'authenticated', 'any', 'deny'],
};
export const cityRuleLabels: Partial<Record<AccessRule, string>> = {
	'merchant-owner': 'Merchant owns this listing',
	merchant: 'Any merchant',
	authenticated: 'Any signed-in user',
	member: 'Active members only',
	'report-worker': 'Reporting identity only',
	any: 'Public',
	deny: 'Block all',
};
export const cityDecisionLabels: Record<AccessDecision, string> = {
	allowed: 'Allowed',
	'sign-in-required': '401 · Sign-in required',
	'reauthentication-required': '401 · Session expired',
	forbidden: '403 · Permission denied',
};

export function checkCityAccess(
	job: CityAccessJob,
	actor: CityActor,
	rule: AccessRule = cityAccessJobs[job].rule,
	ownerId?: string,
) {
	return evaluateAccess(rule, cityActors[actor], ownerId);
}

export function newCityAccessState() {
	return {
		rules: {} as Record<string, Partial<Record<CityAccessJob, AccessRule>>>,
		previewLookupFirst: {} as Record<string, true>,
		previews: {} as Record<string, { expires: number; store: string }>,
		totals: {
			allowed: 0,
			'correct-refusal': 0,
			'wrong-refusal': 0,
			unavailable: 0,
			violation: 0,
		} satisfies Record<CityAccessOutcome, number>,
		exposures: 0,
		priceChanges: 0,
	};
}

export function cityAccessRule(
	state: ReturnType<typeof newCityAccessState>,
	node: string,
	job: CityAccessJob,
) {
	return state.rules[node]?.[job] ?? cityAccessJobs[job].rule;
}
