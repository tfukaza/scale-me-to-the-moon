import { describe, expect, it } from 'vitest';
import { LockReservations, LockTable } from '../locks';

describe('LockTable', () => {
	it('gives a free lock at once and lines up whoever comes next', () => {
		const locks = new LockTable<string>();
		expect(locks.acquire('lot-7', 'ada')).toBe(true);
		expect(locks.acquire('lot-7', 'bo')).toBe(false);
		expect(locks.acquire('lot-7', 'cy')).toBe(false);
		expect(locks.held('lot-7')).toBe(true);
		expect(locks.waiting('lot-7')).toBe(2);
	});

	it('hands the lock to the next in line, in arrival order, and frees it after the last', () => {
		const locks = new LockTable<string>();
		for (const who of ['ada', 'bo', 'cy']) locks.acquire('lot-7', who);
		expect(locks.release('lot-7')).toBe('bo');
		expect(locks.held('lot-7')).toBe(true);
		expect(locks.release('lot-7')).toBe('cy');
		expect(locks.release('lot-7')).toBeUndefined();
		expect(locks.held('lot-7')).toBe(false);
		expect(locks.acquire('lot-7', 'di')).toBe(true);
	});

	it('keeps separate lines for separate names', () => {
		const locks = new LockTable<string>();
		expect(locks.acquire('lot-7', 'ada')).toBe(true);
		expect(locks.acquire('lot-9', 'bo')).toBe(true);
		expect(locks.acquire('lot-7', 'cy')).toBe(false);
		expect(locks.release('lot-9')).toBeUndefined();
		expect(locks.release('lot-7')).toBe('cy');
		expect(locks.release('unknown')).toBeUndefined();
	});
});

describe('LockReservations', () => {
	it('hands one lock out in arrival order and keeps other locks apart', () => {
		const locks = new LockReservations();
		expect(locks.reserve('a', 100, 15, 5000)).toBe(115);
		expect(locks.reserve('a', 100, 15, 5000)).toBe(130);
		expect(locks.reserve('b', 100, 15, 5000)).toBe(115);
		expect(locks.freeAt('a')).toBe(130);
	});
	it('gives up without taking the lock past the deadline', () => {
		const locks = new LockReservations();
		locks.reserve('a', 0, 15, 5000);
		expect(locks.reserve('a', 0, 15, 14)).toBeUndefined();
		expect(locks.freeAt('a')).toBe(15);
	});
});
