import { describe, expect, it } from 'vitest';

const components = import.meta.glob('/src/**/*.svelte', {
	eager: true,
	import: 'default',
	query: '?raw',
}) as Record<string, string>;

describe('shared game UI', () => {
	it('keeps native dialogs in the window component', () => {
		const nativeDialogs = Object.entries(components)
			.filter(([, source]) => /<dialog(?:\s|>)/.test(source))
			.map(([path]) => path);
		expect(nativeDialogs).toEqual(['/src/lib/ui/GameWindow.svelte']);
	});

	it('routes each gameplay family through the shared shell', () => {
		const families = [
			'lib/factory/AccessGame.svelte', 'lib/factory/DatabaseGame.svelte',
			'lib/factory/FactoryGame.svelte', 'lib/factory/RenderGame.svelte', 'lib/factory/SandboxGame.svelte',
			'lib/campaign/CatalogWorkshop.svelte', 'lib/campaign/GuestbookWorkshop.svelte',
			'lib/redundancy/BoardDrill.svelte',
			...['clickstream', 'everything', 'incidents', 'link-exchange', 'queues', 'scaling']
				.map(route => 'routes/' + route + '/+page.svelte'),
		];

		for (const path of families) {
			const source = components['/src/' + path];
			expect(source, path).toContain('<GameShell');
			expect(source, path).not.toMatch(/#snippet (tools|measureActions|camera)\b/);
		}
	});
});
