import { decide, type AccessIdentity, type AccessDecision } from '../game/resources/policy';
export type { AccessIdentity, AccessDecision } from '../game/resources/policy';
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

export function evaluateAccess(
	rule: AccessRule,
	identity: AccessIdentity,
	ownerId?: string,
	reportReaderId?: string,
): AccessDecision {
	if (rule === 'merchant-owner') return decide({ role: 'merchant', subject: ownerId }, identity);
	if (rule === 'report-worker-resource') return decide({ role: 'report-worker', subject: reportReaderId }, identity);
	if (rule === 'owner') return decide({ subject: ownerId }, identity);
	if (rule === 'any' || rule === 'authenticated' || rule === 'deny') return decide(rule, identity);
	return decide({ role: rule }, identity);
}
