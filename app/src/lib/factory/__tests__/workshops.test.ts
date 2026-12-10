import { expect, it } from 'vitest';
import { freshState } from '../sandbox-state';
import { starter } from '../topology';
import { archiveFactoryRun, continueWorkshop, factoryKey, readFactoryRun, sandboxKey } from '../workshops';

it('resolves Continue from existing saves without writing a new world', () => {
	const saves = new Map<string, string>();
	const storage = { getItem: (key: string) => saves.get(key) ?? null };
	expect(continueWorkshop(storage)).toBeNull();
	saves.set(factoryKey, JSON.stringify({ board: starter(), offer: 'catalog' }));
	saves.set(sandboxKey, JSON.stringify(freshState(7143)));
	expect(continueWorkshop(storage)).toEqual({ mode: 'factory', name: 'Catalog launch' });
	saves.set('moon-last-workshop', 'sandbox');
	expect(continueWorkshop(storage)?.mode).toBe('factory');
	saves.delete(factoryKey);
	expect(continueWorkshop(storage)).toBeNull();
	expect(saves.has(sandboxKey)).toBe(true);
	saves.set(factoryKey, JSON.stringify({ board: starter(), offer: 'catalog' }));
	saves.set(sandboxKey, '{}');
	expect(continueWorkshop(storage)?.mode).toBe('factory');
	saves.set(factoryKey, 'invalid');
	expect(continueWorkshop(storage)).toBeNull();
});

it('retains each opening contract’s board when visiting the other contracts', () => {
	const saves = new Map<string, string>();
	const storage = { getItem: (key: string) => saves.get(key) ?? null, setItem: (key: string, value: string) => saves.set(key, value) };
	const blog = { board: starter(), offer: 'blog' };
	const catalog = { board: starter('connected'), offer: 'catalog' };
	storage.setItem(factoryKey, JSON.stringify(blog));
	archiveFactoryRun(storage, readFactoryRun(storage)!);
	archiveFactoryRun(storage, catalog);
	const relay = { board: starter(), offer: 'relay', time: 23 };
	const archive = { board: starter('connected'), offer: 'archive', time: 55 };
	archiveFactoryRun(storage, relay);
	archiveFactoryRun(storage, archive);
	expect(readFactoryRun(storage, 'blog')).toEqual(blog);
	expect(readFactoryRun(storage, 'catalog')).toEqual(catalog);
	expect(readFactoryRun(storage, 'archive')).toEqual(archive);
	expect(readFactoryRun(storage, 'relay')).toEqual(relay);
	saves.delete(factoryKey + ':relay');
	saves.set(factoryKey + ':advanced', JSON.stringify(archive));
	expect(readFactoryRun(storage, 'relay')).toBeUndefined();
	saves.set(factoryKey + ':advanced', JSON.stringify(relay));
	expect(readFactoryRun(storage, 'relay')).toEqual(relay);
});

it('keeps a locked contract checkpoint while Continue selects an available run', () => {
	const saves = new Map<string, string>();
	const storage = { getItem: (key: string) => saves.get(key) ?? null, setItem: (key: string, value: string) => saves.set(key, value) };
	const locked = { board: starter(), offer: 'relay' };
	storage.setItem(factoryKey, JSON.stringify(locked));
	expect(continueWorkshop(storage)).toBeNull();

	archiveFactoryRun(storage, { board: starter(), offer: 'catalog' });
	expect(continueWorkshop(storage)).toEqual({ mode: 'factory', name: 'Catalog launch' });
	expect(readFactoryRun(storage)).toEqual(locked);
});
