import { describe, expect, it } from 'vitest';
import { missionById } from '../catalog';
import { recipeControl } from '../workshop-design';
import { measure } from '../runtime';

describe('Festival poster publication', () => {
	it('leaves the printed URL on v1 when a new immutable key is published', () => {
		const goal = missionById.get('edge-ticket')!;
		const purge = measure(goal, { assets: 'CDN + invalidate' });
		const key = measure(goal, { assets: 'CDN + versioned URLs' });
		expect(purge).toMatchObject({ passed: true, metrics: { 'Stale viewer replies': 1, 'Incorrect replies outside correction window': 0 } });
		expect(key.passed).toBe(false);
		expect(key.metrics['Incorrect replies outside correction window']).toBeGreaterThan(0);
		expect(key.evidence?.[0].rows[0]).toEqual(['Far', 'Poster-v1', 'Edge hit', 'v2', 'v1', '50 ms']);
	});
});

describe('Junior upload contracts', () => {
	const small = (mode: string) => measure(missionById.get('buffer-admission')!, { mode });
	const large = (transport: string, cleanup: string, mode = 'Buffered') =>
		measure(missionById.get('async-receipt')!, { transport, mode, cleanup });
	it('checks immediate status independently of file completion', () => {
		expect(small('Inline')).toMatchObject({ passed: false, metrics: { 'Complete files ready by deadline': 4, 'Receipts with missing job state': 0 } });
		expect(small('Before handoff')).toMatchObject({ passed: false, metrics: { 'Complete files ready by deadline': 4, 'Receipts with missing job state': 4 } });
		expect(small('Buffered')).toMatchObject({ passed: true, metrics: { 'Pollable receipts within 500 ms of final byte': 4 } });
	});
	it('reuses the saved Node.js acknowledgement setting across both scenarios', () => {
		expect(recipeControl('buffer-admission', 'mode')).toBe('queue/mode/Processing');
		expect(recipeControl('async-receipt', 'mode')).toBe('queue/mode/Processing');
	});
	it('sends a real interrupted practice upload without consuming the graded files', () => {
		const run = missionById.get('async-receipt')!.start({mode: 'Buffered', transport: 'Stream chunks', cleanup: 'Keep staged chunks'});
		expect(run.practice('Interrupted upload', 5)).toHaveLength(5);
		expect(run.practice('Interrupted upload', 1)[0]).toContain('6 MiB retained');
		expect(run.snapshot()['Abandoned staging (MiB)']).toBe(0);
	});
	it('counts the real memory and abandoned bytes across overlapping files', () => {
		const whole = large('Whole body', 'Keep staged chunks');
		const retained = large('Stream chunks', 'Keep staged chunks');
		const discarded = large('Stream chunks', 'Discard staged chunks');
		expect(whole).toMatchObject({ passed: false, metrics: { 'Complete files ready by deadline': 3, 'Abandoned staging (MiB)': 0, 'Staging writes': 3 } });
		expect(whole.metrics['Peak API body memory (MiB)']).toBeGreaterThan(8);
		expect(retained).toMatchObject({ passed: false, metrics: { 'Peak API body memory (MiB)': 8, 'Abandoned staging (MiB)': 6, 'Incomplete files published': 0 } });
		expect(retained.evidence?.[0].issue).toContain('Retake.mov');
		expect(discarded).toMatchObject({ passed: true, metrics: { 'Peak API body memory (MiB)': 8, 'Abandoned staging (MiB)': 0, 'Staging writes': 25 } });
		expect(large('Stream chunks','Discard staged chunks','Before handoff').passed).toBe(false);
	});
});
