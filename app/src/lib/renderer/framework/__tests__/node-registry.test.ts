import { describe, it, expect } from 'vitest';
import { defineNode, getNodeSchema, hasNodeSchema, FALLBACK_SIMPLE_SCHEMA } from '../node-registry';
import '../built-in-nodes'; // populates REGISTRY at module load

describe('defineNode + getNodeSchema', () => {
	it('returns the registered schema for built-in types', () => {
		const server = getNodeSchema('server');
		expect(server?.layout).toBe('container');
		expect(server?.defaultSize).toEqual({ width: 1080, height: 1300 });
		expect(server?.slots?.pipelines?.region).toBe('middle');
		expect(server?.slots?.['adapter-in']?.alignWith).toBe('pipelines');
	});

	it('marks simple-node types correctly', () => {
		expect(getNodeSchema('database')?.layout).toBe('simple');
		expect(getNodeSchema('gateway')?.layout).toBe('simple');
	});

	it('hasNodeSchema returns true for known types', () => {
		expect(hasNodeSchema('server')).toBe(true);
		expect(hasNodeSchema('database')).toBe(true);
	});

	it('returns undefined / false for unknown types', () => {
		// Type-cast since NodeType is a union — testing runtime behavior.
		expect(getNodeSchema('worker-pod' as never)).toBeUndefined();
		expect(hasNodeSchema('worker-pod' as never)).toBe(false);
	});

	it('defineNode replaces existing entries', () => {
		defineNode('gateway', { layout: 'simple', defaultSize: { width: 200, height: 200 }, header: 'compact' });
		expect(getNodeSchema('gateway')?.defaultSize).toEqual({ width: 200, height: 200 });
		expect(getNodeSchema('gateway')?.header).toBe('compact');
		// Restore
		defineNode('gateway', { layout: 'simple', defaultSize: { width: 160, height: 120 }, header: 'none' });
	});

	it('FALLBACK_SIMPLE_SCHEMA is the renderer\'s default when no entry exists', () => {
		expect(FALLBACK_SIMPLE_SCHEMA.layout).toBe('simple');
		expect(FALLBACK_SIMPLE_SCHEMA.defaultSize).toEqual({ width: 160, height: 120 });
	});
});
