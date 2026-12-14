import { expect, it } from 'vitest';
import { PublishedAssets } from '../published-assets';

it('serves a version only after publication and retains it under its own URL', () => {
	const assets = new PublishedAssets(true);
	assets.publish('Poster', 1);
	expect(assets.read('Poster-v2')).toBeUndefined();
	assets.publish('Poster', 2);
	expect(assets.read('Poster-v1')).toBe(1);
	expect(assets.read('Poster-v2')).toBe(2);
});

it('replaces the contents of a fixed URL without touching the map', () => {
	const assets = new PublishedAssets(false);
	assets.publish('Poster', 1);
	assets.publish('Map', 1);
	assets.publish('Poster', 2);
	expect(assets.read('Poster')).toBe(2);
	expect(assets.read('Map')).toBe(1);
});
