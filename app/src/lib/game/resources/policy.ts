export interface AccessIdentity {
	readonly id: string;
	readonly roles: readonly string[];
	readonly authentication: 'anonymous' | 'authenticated' | 'expired';
}

export type AccessRule =
	| 'any'
	| 'authenticated'
	| 'merchant'
	| 'owner'
	| 'merchant-owner'
	| 'member'
	| 'report-worker'
	| 'report-worker-resource'
	| 'staff'
	| 'deny';

export type AccessDecision = 'allowed' | 'sign-in-required' | 'reauthentication-required' | 'forbidden';

/**
 * The one policy check of the game: decide access to one operation on one resource. Roles and identity must
 * come from the verified caller. Every level that guards a resource states its rule as data and asks here.
 */
export function evaluateAccess(
	rule: AccessRule,
	identity: AccessIdentity,
	ownerId?: string,
	reportReaderId?: string,
): AccessDecision {
	if (rule === 'any') return 'allowed';
	if (rule === 'deny') return 'forbidden';
	if (identity.authentication === 'anonymous') return 'sign-in-required';
	if (identity.authentication === 'expired') return 'reauthentication-required';
	if (rule === 'authenticated') return 'allowed';
	if (rule === 'owner') return identity.id === ownerId ? 'allowed' : 'forbidden';
	if (rule === 'merchant-owner')
		return identity.id === ownerId && identity.roles.includes('merchant') ? 'allowed' : 'forbidden';
	if (rule === 'report-worker-resource')
		return identity.id === reportReaderId && identity.roles.includes('report-worker') ? 'allowed' : 'forbidden';
	return identity.roles.includes(rule) ? 'allowed' : 'forbidden';
}
