export interface AccessIdentity {
	readonly id: string;
	readonly roles: readonly string[];
	readonly authentication: 'anonymous' | 'authenticated' | 'expired';
}

export type AccessDecision = 'allowed' | 'sign-in-required' | 'reauthentication-required' | 'forbidden';

export type Requirement = 'any' | 'deny' | 'authenticated' | { role?: string; subject?: string | undefined };

export function decide(rule: Requirement, identity: AccessIdentity): AccessDecision {
	if (rule === 'any') return 'allowed';
	if (rule === 'deny') return 'forbidden';
	if (identity.authentication === 'anonymous') return 'sign-in-required';
	if (identity.authentication === 'expired') return 'reauthentication-required';
	if (rule === 'authenticated') return 'allowed';
	if ('subject' in rule && identity.id !== rule.subject) return 'forbidden';
	if (rule.role !== undefined && !identity.roles.includes(rule.role)) return 'forbidden';
	return 'allowed';
}
