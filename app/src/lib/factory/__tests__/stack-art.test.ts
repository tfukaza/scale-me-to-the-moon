import { describe, expect, it } from 'vitest';
import { machineSprite, machineSprites } from '../machine-sprites';
import { publishingArt, stackArt, stackLabel, stackTiers } from '../stack-art';

describe('technology artwork', () => {
	it('registers every supported installation size with matching motion and preview art', () => {
		for (const art of stackArt) {
			const count = stackTiers(art);
			const sprites = Array.from({ length: count }, (_, i) => machineSprite('primary', i + 1, art));
			expect(new Set(sprites.map(s => s.url)).size).toBe(count);
			for (const sprite of sprites) {
				expect(machineSprites).toContain(sprite);
				expect(sprite.motionUrl).toBe(sprite.url.replace('/stack/', '/stack/motion/'));
			}
			expect(machineSprite('primary', count + 1, art)).toBe(sprites[count - 1]);
		}
	});

	it('keeps saved names and instance numbers and distinguishes writer and reader art', () => {
		expect(stackLabel('Primary database 02', publishingArt.primary)).toBe('Primary database 02 · PostgreSQL');
		expect(stackLabel('Redis cache', publishingArt.cache)).toBe('Redis cache');
		expect(stackLabel('Fiber 1', publishingArt.client)).toBe('Fiber 1');
		expect(machineSprite('primary', 3, publishingArt.primary).url)
			.not.toBe(machineSprite('replica', 3, publishingArt.replica).url);
	});
});
