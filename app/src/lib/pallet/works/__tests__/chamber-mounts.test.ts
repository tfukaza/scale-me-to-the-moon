import { expect, it } from 'vitest';
import { chamberPoint, registerChambers, tierRise } from '../chamber-mounts';
import { atOffset, placedAt, WorkshopCamera } from '../workshop-camera';

it('keeps the crosses and a single transfer line attached through movement and stack changes', () => {
	for (const [w, h, unit] of [[960, 560, 1], [981, 511, 1 / 1.25], [811, 469, 2 / 1.5]]) {
		const camera = new WorkshopCamera({ w, h }, unit);
		const base = placedAt(camera.feet({ x: 444, y: 266 }), { x: -3, y: 1 });
		for (const height of [0, tierRise]) {
			const foot = atOffset(base, 0, 0, height);
			const parent = camera.anchor(foot);
			const seats = registerChambers(camera, foot);
			for (const [i, x, y] of [[0, -48, -25], [1, 48, -25], [2, 0, 3]]) {
				expect(seats[i].position).toEqual({ x: parent.x + x, y: parent.y + y });
				expect(seats[i].cross).toEqual({ x: parent.x + x, y: parent.y + y - 4 });
			}
			for (const i of [0, 1]) {
				const alongV = i === 1;
				const from = seats[i].path(alongV);
				const into = seats[2].path(alongV);
				expect(from.slice(48)).toEqual(into.slice(0, 25));
				const { x, y } = seats[i].position;
				expect(from).toEqual(from.map((_, j) => chamberPoint(x, y, alongV, j - 24)));
			}
		}
	}
});
