import { gridLoad, kitFrame, pipeFrame } from './grid-cargo';
import { type Mark } from '../../game/packet-mark';

export function dockPipe(
	ctx: CanvasRenderingContext2D, art: HTMLImageElement,
	bed: { x: number; y: number }, delivered?: Mark,
) {
	if (!delivered) return;
	const receipt = delivered.stage === 'Save receipt';
	const frame = pipeFrame(receipt ? delivered.request?.order.actual[0]?.cargo : delivered.cargo);
	if (frame !== undefined) gridLoad(ctx, art, receipt ? kitFrame(undefined, true) : frame, bed.x, bed.y);
}

// The reader and its pointer silhouette reset together on a rapid second call.
// A dispatch only knows the input. Roll out the actual delivery and
// expose the paper docket. A missing item trips its own mechanical stop.
