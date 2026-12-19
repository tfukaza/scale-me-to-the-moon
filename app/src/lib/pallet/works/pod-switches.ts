export const podSwitchArt = '/machines/pod-switches.png';
const tracks = { hardware: 0, purchase: 1, toleration: 2 } as const;

export type PodLever = 'spread' | 'autoscale';

/** The two governor positions share a row with the two distributor positions. */
export function policyLever(ctx: CanvasRenderingContext2D, sheet: HTMLImageElement,
	x: number, y: number, control: PodLever, on: boolean) {
	const col = (control === 'autoscale' ? 2 : 0) + Number(on);
	ctx.drawImage(sheet, col * 48, 132, 48, 44, x - 24, y - 27, 48, 44);
}

/** Each lever shares its socket's ground point in both detents. The
 * warning flag rises at the back without covering the fitted accessory. */
export function drawPodSwitch(
	ctx: CanvasRenderingContext2D, sheet: HTMLImageElement, x: number, y: number,
	control: keyof typeof tracks, on: boolean, blocked: boolean,
) {
	const col = Number(on) + (blocked ? 2 : 0);
	ctx.drawImage(sheet, col * 48, tracks[control] * 44, 48, 44, x - 24, y - 27, 48, 44);
}
