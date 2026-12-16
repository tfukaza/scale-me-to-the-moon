import { expect, it } from 'vitest';
import { shadeLowerRail } from '../floor-conveyor';
import { corner, rim } from '../lunar-atlas.json';

it('follows both rail diagonals and the moving gates without dimming pickup lights', () => {
	const width = 480;
	const { size, originY } = rim.gate;
	const pixels = new Uint8ClampedArray(4 * width * 2 * (rim.height + size));
	const at = (x: number, y: number) => 4 * (y * width + x);
	const gate = rim.height * 2 + originY;
	const track = rim.originY + rim.trackY + corner[1];
	const bed = at(80, track);
	const guard = at(400, track + rim.height);
	const left = at(80 - 25, track - 14);
	const right = at(80 + 24, track - 14);
	const front = at(400, track + rim.height + 12);
	const leftGate = at(size / 2 + 4, gate + 2);
	const rightGate = at(size / 2 - 5, gate + 2 + size);
	const raised = at(size * 3 + size / 2 + 4, gate - 4);
	const signal = at(size * 4 + size / 2, gate - 6);
	const lamp = [140, 234, 213, 255];
	for (const i of [bed, guard, left, right, front, leftGate, rightGate, raised])
		pixels.set([200, 200, 200, 187], i);
	pixels.set(lamp, signal);
	shadeLowerRail(pixels, width);
	expect(pixels[bed]).toBeGreaterThan(145);
	expect(pixels[bed]).toBeLessThan(175);
	for (const i of [guard, left, right]) expect(pixels[i]).toBe(pixels[bed]);
	expect(pixels[front]).toBeGreaterThan(pixels[guard]);
	expect(pixels[leftGate]).toBe(pixels[rightGate]);
	expect(pixels[raised]).toBeLessThan(pixels[leftGate]);
	expect(pixels[leftGate + 3]).toBe(187);
	expect([...pixels.slice(signal, signal + 4)]).toEqual(lamp);
	expect(pixels[3]).toBe(0);
});
