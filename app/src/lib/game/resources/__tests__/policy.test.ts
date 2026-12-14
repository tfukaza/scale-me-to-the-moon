import { describe, expect, it } from 'vitest';
import { evaluateAccess, type AccessIdentity } from '../../../factory/access-rules';

describe('Access rules', () => {
	const merchant: AccessIdentity = { id: 'bo', authentication: 'authenticated', roles: ['merchant'] };
	it('checks verified identity and ownership separately', () => {
		expect(evaluateAccess('merchant', merchant, 'ada')).toBe('allowed');
		expect(evaluateAccess('merchant-owner', merchant, 'ada')).toBe('forbidden');
		expect(evaluateAccess('merchant-owner', merchant, 'bo')).toBe('allowed');
		expect(evaluateAccess('merchant-owner', { ...merchant, roles: [] }, 'bo')).toBe('forbidden');
	});

	it('keeps public reads open while distinguishing missing and expired sessions', () => {
		const expired = { ...merchant, authentication: 'expired' } as const;
		const anonymous = { ...merchant, authentication: 'anonymous' } as const;
		expect(evaluateAccess('any', expired)).toBe('allowed');
		expect(evaluateAccess('merchant', expired)).toBe('reauthentication-required');
		expect(evaluateAccess('merchant', anonymous)).toBe('sign-in-required');
	});
});

describe('rules that name a role or a resource', () => {
	const worker: AccessIdentity = { id: 'report-job', authentication: 'authenticated', roles: ['report-worker'] };
	it('lets a role rule through for anyone who holds the role', () => {
		expect(evaluateAccess('report-worker', worker)).toBe('allowed');
		expect(evaluateAccess('staff', worker)).toBe('forbidden');
	});

	it('ties a resource rule to the one identity named on the resource', () => {
		expect(evaluateAccess('report-worker-resource', worker, undefined, 'report-job')).toBe('allowed');
		expect(evaluateAccess('report-worker-resource', worker, undefined, 'another-job')).toBe('forbidden');
		expect(evaluateAccess('report-worker-resource', { ...worker, roles: [] }, undefined, 'report-job')).toBe('forbidden');
	});

	it('refuses everyone under deny, signed in or not', () => {
		expect(evaluateAccess('deny', worker)).toBe('forbidden');
		expect(evaluateAccess('deny', { ...worker, authentication: 'anonymous' })).toBe('forbidden');
	});
});
