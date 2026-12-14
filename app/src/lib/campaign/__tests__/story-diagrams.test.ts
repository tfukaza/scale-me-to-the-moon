import { expect, it } from 'vitest';
import { diagramFloor } from '../diagram-floor';
import { campaignScripts } from '../campaign-scripts';
import { guidedScripts } from '../guided-scripts';

it('gives each route a description and places every stop on the scene', () => {
	for (const script of [...Object.values(guidedScripts), ...Object.values(campaignScripts)]) {
		if (!script) continue;
		for (const { diagram } of script.lesson) {
			if (!diagram) continue;
			const stops = new Set(diagram.nodes.map(node => node.id));
			expect(stops.size).toBe(diagram.nodes.length);
			expect(diagram.description.trim()).toBeTruthy();
			for (const node of diagram.nodes) {
				expect(diagram.platforms.some(p =>
					node.x >= p.x && node.x <= p.x + p.width && node.y >= p.y && node.y <= p.y + p.height
				)).toBe(true);
			}
			for (const route of diagram.routes) {
				for (const id of route.path) expect(stops.has(id), id).toBe(true);
			}
		}
	}
});

it('shows the first scan reaching the festival and the repeat stopping at the nearby copy', () => {
	const script = guidedScripts['edge-opening'];
	const page = script.objectives.find(step => step.id === 'add-cdn')?.intro?.find(page => page.diagram);
	expect(script.lesson).toContain(page);
	const diagram = page!.diagram!;
	const first = diagramFloor(diagram, 0);
	const repeat = diagramFloor(diagram, 1);
	expect(first.nodes).toEqual(repeat.nodes);
	expect(first.frame).toEqual(repeat.frame);
	expect(first.routes).toHaveLength(2);
	expect(first.destination).toBe('festival');
	expect(repeat.destination).toBe('copy');
	expect(first.routes.map(r => r.pts)).toEqual(repeat.routes.map(r => r.pts));
	const changed = first.routes.filter((r, i) => repeat.routes[i].jacket !== r.jacket);
	expect(changed.map(r => r.id)).toEqual(['copy>festival']);
	const tools = new Map(diagram.nodes.map(node => [node.id, node.tool]));
	expect(diagram.routes.map(route => route.path.map(id => tools.get(id)))).toEqual([
		['fiber', 'cdn', 'app'],
		['fiber', 'cdn'],
	]);
});

it('shows a task waiting at the broker and going to either worker on the Dispatch desk starter', () => {
	const diagram = guidedScripts['priority-fairness'].opening.find(page => page.diagram)!.diagram!;
	const tools = new Map(diagram.nodes.map(node => [node.id, node.tool]));
	expect(diagram.routes.map(route => route.path.map(id => tools.get(id)))).toEqual([
		['fiber', 'queue'],
		['queue', 'worker'],
		['queue', 'worker'],
	]);
	expect(new Set(diagram.routes.map((_, i) => diagramFloor(diagram, i).destination)).size).toBe(3);
});
