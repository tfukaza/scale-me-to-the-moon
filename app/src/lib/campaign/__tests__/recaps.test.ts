import { expect, it } from 'vitest';
import { difficulties } from '../availability';
import { menuChapters } from '../chapters';
import { recaps } from '../recaps';
import { fulfillmentScripts } from '../fulfillment-scripts';

it.each(['first-server', ...difficulties.flatMap(tier => menuChapters(tier).map(c => c.id))])(
	'%s has a scenario recap independent of the last goal played', id => {
		expect(recaps[id]?.length).toBeGreaterThan(0);
		for (const paragraph of recaps[id]) {
			expect(paragraph.trim()).not.toBe('');
			expect(paragraph.replace(/\[\[[^\]]+\]\]/g, '')).not.toMatch(/\[\[|\]\]/);
		}
	},
);

it.each(Object.keys(fulfillmentScripts))('%s leads from the premise to a measurement and explains success', id => {
	const script = fulfillmentScripts[id];
	expect(script.opening[0].paragraphs.join(' ')).toContain('Comet Parcel');
	expect(script.opening.at(-1)?.paragraphs.join(' ')).toContain('[[Measure]]');
	expect(script.explainSuccess).toBe(true);
	expect(script.debrief).toBeTypeOf('function');
});
