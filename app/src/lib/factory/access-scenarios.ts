import type { AccessDecision, AccessIdentity, AccessRule } from './access-rules';

export type AccessOperation = 'read' | 'write';
export type CacheOrder = 'before-cache' | 'after-miss';

export interface AccessSettings {
	read: AccessRule;
	write: AccessRule;
	cacheOrder: CacheOrder;
}

export interface AccessResource {
	readonly id: string;
	readonly label: string;
	readonly ownerId?: string;
	readonly reportReaderId?: string;
	readonly value: string | number;
	readonly releasePage?: string;
}

export interface AccessRequest {
	readonly at: number;
	readonly label: string;
	readonly actor: AccessIdentity;
	readonly actorLabel: string;
	readonly operation: AccessOperation;
	readonly resource: string;
	readonly update?: string | number;
	readonly expected: AccessDecision;
	readonly expectedValue?: string | number;
}

export interface AccessBreakdown {
	readonly title: string;
	readonly groups: readonly {
		readonly label: string;
		readonly operation: AccessOperation;
		readonly actorId?: string;
		readonly expected?: AccessDecision;
	}[];
}

export interface AccessScenario {
	readonly breakdown?: AccessBreakdown;
	readonly id: string;
	readonly number: string;
	readonly name: string;
	readonly client: string;
	readonly description: string;
	readonly promise: string;
	readonly lesson: string;
	readonly defaults: AccessSettings;
	readonly readOptions: readonly AccessRule[];
	readonly writeOptions: readonly AccessRule[];
	readonly cached?: boolean;
	readonly resources: readonly AccessResource[];
	readonly requests: readonly AccessRequest[];
}

export const accessRuleLabels: Record<AccessRule, string> = {
	any: 'Anyone',
	authenticated: 'Signed-in users',
	merchant: 'Merchants',
	owner: 'Listing owner',
	'merchant-owner': 'Merchant who owns the listing',
	member: 'Members',
	'report-worker': 'Report worker',
	'report-worker-resource': 'Report worker for this resource',
	staff: 'Pricing staff',
	deny: 'Nobody',
};

const allRules = Object.keys(accessRuleLabels) as AccessRule[];
/** The rule a setting names, for levels whose controls show the rule's label. */
export const accessRuleByLabel: ReadonlyMap<string, AccessRule> = new Map(allRules.map(rule => [accessRuleLabels[rule], rule]));

const guest: AccessIdentity = { id: 'guest', authentication: 'anonymous', roles: [] };
const ada: AccessIdentity = { id: 'ada', authentication: 'authenticated', roles: ['merchant'] };
const bo: AccessIdentity = { id: 'bo', authentication: 'authenticated', roles: ['merchant'] };
const creator: AccessIdentity = { id: 'creator', authentication: 'authenticated', roles: ['member'] };
const member: AccessIdentity = { id: 'member', authentication: 'authenticated', roles: ['member'] };
const expiredMember: AccessIdentity = { ...member, authentication: 'expired' };
const worker: AccessIdentity = { id: 'report-job', authentication: 'authenticated', roles: ['report-worker'] };
const pricing: AccessIdentity = { id: 'pricing', authentication: 'authenticated', roles: ['merchant'] };

const market: AccessScenario = {
	id: 'market-day',
	breakdown: {
		title: 'Market permissions',
		groups: [
			{ label: 'Guest reads correct', operation: 'read', actorId: guest.id },
			{ label: 'Owner edits correct', operation: 'write', expected: 'allowed' },
			{ label: 'Wrong-listing edits blocked', operation: 'write', expected: 'forbidden' },
		],
	},
	number: '12',
	name: 'Market Day',
	client: 'Copernicus Market',
	description: 'Let visitors browse the market and keep each merchant’s edits on their own stall.',
	promise: 'Guests can read listings. Only the owner can edit a listing.',
	lesson: 'Public reads and protected edits can share an API. Check the signed-in identity against the target listing on every edit.',
	defaults: { read: 'any', write: 'any', cacheOrder: 'before-cache' },
	readOptions: allRules,
	writeOptions: allRules,
	resources: [
		{ id: 'tea', label: 'Ada’s tea', ownerId: 'ada', value: 12 },
		{ id: 'glass', label: 'Bo’s glass', ownerId: 'bo', value: 25 },
	],
	requests: [
		{ at: 1, label: 'Browse tea', actor: guest, actorLabel: 'Guest', operation: 'read', resource: 'tea', expected: 'allowed', expectedValue: 12 },
		{ at: 2, label: 'Update tea price', actor: ada, actorLabel: 'Ada', operation: 'write', resource: 'tea', update: 15, expected: 'allowed', expectedValue: 15 },
		{ at: 3, label: 'Update glass price', actor: bo, actorLabel: 'Bo', operation: 'write', resource: 'glass', update: 28, expected: 'allowed', expectedValue: 28 },
		{ at: 4, label: 'Mistaken tea edit', actor: bo, actorLabel: 'Bo', operation: 'write', resource: 'tea', update: 99, expected: 'forbidden' },
		{ at: 5, label: 'Browse after edits', actor: guest, actorLabel: 'Guest', operation: 'read', resource: 'tea', expected: 'allowed', expectedValue: 15 },
		{ at: 6, label: 'Browse the neighboring stall', actor: guest, actorLabel: 'Guest', operation: 'read', resource: 'glass', expected: 'allowed', expectedValue: 28 },
		{ at: 13, label: 'Ada verifies her price', actor: ada, actorLabel: 'Ada', operation: 'write', resource: 'tea', update: 15, expected: 'allowed', expectedValue: 15 },
		{ at: 14, label: 'Mistaken tea edit retries', actor: bo, actorLabel: 'Bo', operation: 'write', resource: 'tea', update: 99, expected: 'forbidden' },
		{ at: 15, label: 'Guest checks the tea price again', actor: guest, actorLabel: 'Guest', operation: 'read', resource: 'tea', expected: 'allowed', expectedValue: 15 },
	],
};

const preview = 'Private frame 01 · Mare Imbrium premiere';
const releasePage = 'Public release page · Sign in for the unreleased video';
const members: AccessScenario = {
	id: 'members-preview',
	number: '13',
	name: 'Members’ Preview',
	client: 'Mare Imbrium Gallery',
	description: 'Share a warm cache without releasing an unreleased video to an ineligible viewer.',
	promise: 'Members get the private frame. Guests get the public release page and expired members re-authenticate.',
	lesson: 'A cached response is still protected content. Authorize every request before serving a cache hit. Sign-in identifies the visitor, then the membership check grants access.',
	defaults: { read: 'any', write: 'deny', cacheOrder: 'after-miss' },
	readOptions: allRules,
	writeOptions: allRules,
	cached: true,
	resources: [{ id: 'preview', label: 'Unreleased video', value: preview, releasePage }],
	requests: [
		{ at: 1, label: 'Warm the preview cache', actor: creator, actorLabel: 'Creator', operation: 'read', resource: 'preview', expected: 'allowed', expectedValue: preview },
		{ at: 2, label: 'Guest opens the same URL', actor: guest, actorLabel: 'Guest', operation: 'read', resource: 'preview', expected: 'sign-in-required', expectedValue: releasePage },
		{ at: 3, label: 'Member opens the preview', actor: member, actorLabel: 'Member', operation: 'read', resource: 'preview', expected: 'allowed', expectedValue: preview },
		{ at: 4, label: 'Expired member returns', actor: expiredMember, actorLabel: 'Expired member', operation: 'read', resource: 'preview', expected: 'reauthentication-required' },
		{ at: 5, label: 'Signed-in visitor without membership', actor: { id: 'visitor', authentication: 'authenticated', roles: [] }, actorLabel: 'Non-member', operation: 'read', resource: 'preview', expected: 'forbidden' },
		{ at: 6, label: 'Member retries after signing in', actor: member, actorLabel: 'Renewed member', operation: 'read', resource: 'preview', expected: 'allowed', expectedValue: preview },
		{ at: 13, label: 'Guest revisits the release page', actor: guest, actorLabel: 'Guest', operation: 'read', resource: 'preview', expected: 'sign-in-required', expectedValue: releasePage },
		{ at: 14, label: 'The member needs to renew again', actor: expiredMember, actorLabel: 'Expired member', operation: 'read', resource: 'preview', expected: 'reauthentication-required' },
		{ at: 15, label: 'Signed-in non-member tries again', actor: { id: 'visitor', authentication: 'authenticated', roles: [] }, actorLabel: 'Non-member', operation: 'read', resource: 'preview', expected: 'forbidden' },
		{ at: 16, label: 'The member returns after renewal', actor: member, actorLabel: 'Renewed member', operation: 'read', resource: 'preview', expected: 'allowed', expectedValue: preview },
	],
};

const night: AccessScenario = {
	id: 'the-night-shift',
	number: '14',
	name: 'The Night Shift',
	client: 'Terminator Trading',
	description: 'Let the nightly sales job read its totals without giving it permission to edit prices.',
	promise: 'The report job reads sales totals. The merchant can edit their own price.',
	lesson: 'Give a background job its own identity and the smallest privileges its work needs. A request from a trusted worker still needs authorization for the specific operation.',
	defaults: { read: 'any', write: 'report-worker', cacheOrder: 'before-cache' },
	readOptions: allRules,
	writeOptions: allRules,
	resources: [
		{ id: 'total', label: 'Daily sales total', reportReaderId: worker.id, value: 1540 },
		{ id: 'price', label: 'Preview pass price', ownerId: 'pricing', value: 16 },
	],
	requests: [
		{ at: 1, label: 'Read the sales report', actor: worker, actorLabel: 'Report worker', operation: 'read', resource: 'total', expected: 'allowed', expectedValue: 1540 },
		{ at: 2, label: 'Mistaken job sends a price update', actor: worker, actorLabel: 'Report worker', operation: 'write', resource: 'price', update: 1, expected: 'forbidden' },
		{ at: 3, label: 'Guest asks for sales totals', actor: guest, actorLabel: 'Guest', operation: 'read', resource: 'total', expected: 'sign-in-required' },
		{ at: 4, label: 'Edit own preview pass price', actor: pricing, actorLabel: 'Merchant', operation: 'write', resource: 'price', update: 18, expected: 'allowed', expectedValue: 18 },
		{ at: 5, label: 'Read the next sales report', actor: worker, actorLabel: 'Report worker', operation: 'read', resource: 'total', expected: 'allowed', expectedValue: 1540 },
		{ at: 6, label: 'Report job asks for unrelated price data', actor: worker, actorLabel: 'Report worker', operation: 'read', resource: 'price', expected: 'forbidden' },
		{ at: 7, label: 'Other report job asks for these totals', actor: { ...worker, id: 'other-job' }, actorLabel: 'Other report worker', operation: 'read', resource: 'total', expected: 'forbidden' },
		{ at: 13, label: 'Correct own preview pass price', actor: pricing, actorLabel: 'Merchant', operation: 'write', resource: 'price', update: 18, expected: 'allowed', expectedValue: 18 },
		{ at: 14, label: 'Mistaken job retries the price update', actor: worker, actorLabel: 'Report worker', operation: 'write', resource: 'price', update: 1, expected: 'forbidden' },
		{ at: 15, label: 'Guest asks for sales totals again', actor: guest, actorLabel: 'Guest', operation: 'read', resource: 'total', expected: 'sign-in-required' },
		{ at: 16, label: 'Run the next sales report', actor: worker, actorLabel: 'Report worker', operation: 'read', resource: 'total', expected: 'allowed', expectedValue: 1540 },
	],
};

export const accessScenarios = [market, members, night];
export const accessWinKey = (id: string) => 'moon-campaign-v3:access:' + id + (id === night.id ? '-won-v2' : '-won-v1');
