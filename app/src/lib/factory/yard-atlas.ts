// Registration shared by the Three.js bake, both cluster floors and the GPU atlas.
export const padFilm = '/machines/pad-build.png';
export const padSteps = 8;
export const portFaces = ['right', 'bottom', 'left', 'top'] as const;
export const fixtureY = (4 * 3 + 4) * 72;
export const mastY = fixtureY + 72;
export const portY = mastY + 64;
export const yardWidth = 6 * 180;
export const yardHeight = portY + 40;

export function yardX(row: number, size: number, pose: number) {
	return row >= 4 ? (row - 4) * 72 : (pose % 6) * 180 + (size === 72 ? 108 : size === 48 ? 60 : size === 36 ? 24 : 0);
}
export function yardY(row: number, pose: number) {
	if (row === 0 && pose >= 18) return 12 * 72 + Math.floor((pose - 18) / 6) * 72;
	return row >= 4 ? fixtureY : (row * 3 + Math.floor(pose / 6)) * 72;
}
