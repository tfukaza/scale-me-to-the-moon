import { halfTile } from '$lib/render/workshop-camera';
import { kitInsert, type RequestSlip } from '../../game/resources/order';
import { labels } from './grid-cargo.json';
import { pipeColors } from './blueprint-catalog';

export const gridCargo = '/machines/grid-cargo.png';

const singleReel = 33;
export const fullReel = singleReel + 1;
export const fullMaster = fullReel + 2;
export const filmMasterLight = '#9fffd1'; // Matches the proof stripe on the finished reel.

export const fullModel = 38;

/** The submitted data determines the load, independently of the routing
 * stamp. Only a completed operation may light the mint proof. */
export function renditionFrame(request: RequestSlip | undefined, finished = false) {
	if (!request?.rendition) return;
	const pair = request.rendition.media === 'film' ? singleReel : fullModel - 1;
	return pair + Number(request.order.actual.length > 1) + (finished ? 2 : 0);
}

export function filmReelLight(request: RequestSlip | undefined) {
	return renditionFrame(request) === singleReel ? '#58f5ff' : '#ff8250';
}

/** The pallet foot is the center of a half-tile bed in both views. */
export function gridLoad(ctx: CanvasRenderingContext2D, image: HTMLImageElement, frame: number, x: number, y: number, followed = false) {
	ctx.drawImage(image, 32 * frame, 0, 32, 40, x - 16, y - 30, 32, 40);
	// The selected pallet's brass lip rides the bed through the same
	// aperture and depth pass. No marker floats above a closed shaft.
	if (followed) {
		const edge = Math.round(halfTile.x * 0.75);
		for (let dx = -edge; dx < edge; dx++) {
			const dy = Math.round((halfTile.x - Math.abs(dx + 0.5)) * halfTile.y / halfTile.x);
			ctx.fillStyle = dx < 0 ? '#ffbf35' : '#fff297';
			ctx.fillRect(x + dx, y + dy - 2, 1, 2);
		}
	}
}

// The upper reinforcing band varies independently of tank paint.
// Earlier single-fitting packages have only the tank field.
const signal = ['#56ffe6', '#daa4ff', '#ffb264'];
function coneFrame(value: string) {
	const end = value.lastIndexOf(':');
	if (end <= 3) return 7;
	const two = value.lastIndexOf(':', end - 1) > 3;
	const tank = Number(value[two ? end - 1 : end + 1]) - 1;
	if (!Number.isInteger(tank) || tank < 0 || tank >= signal.length || end + 2 !== value.length) return 7;
	return (two && value.endsWith(':2') ? 18 : 8) + tank;
}

export function rowLight(cargo: string) {
	if (cargo.startsWith('plan:')) return '#70ceff';
	if (cargo === 'engine') return '#ffd45a';
	if (cargo === 'nozzle') return '#ffac7a';
	if (cargo === 'cone') return '#ff7966';
	if (cargo === 'tank') return signal[0];
	if (!cargo.startsWith('row:')) return;
	const frame = coneFrame(cargo);
	return signal[frame >= 18 ? frame - 18 : frame - 8];
}

const carrier = [14, 5, 4, 15, 16, 17] as const;
const feedPage = labels.indexOf('feed page');
const headlineEdition = labels.indexOf('headline edition');
const pipeLights = ['#d0a6ff', '#a6ffda', '#ffac76'];
const pipeIndices = new Map<string, number>(pipeColors.map((color, index) => [color, index]));

export function pipeFrame(value?: string) {
	const index = value === undefined ? undefined : pipeIndices.get(value);
	return index === undefined ? undefined : index + 1;
}

export function pipeLight(value?: string) {
	const index = value === undefined ? undefined : pipeIndices.get(value);
	return index === undefined ? undefined : pipeLights[index];
}
/** An upstream refusal still carries the supplied kit insert, even
 * though it never received a program trace on the host. */
export function dispatchFrame(part: number | undefined, loaded: boolean) {
	return !loaded ? 0 : part === undefined ? 7 : carrier[part] ?? 7;
}

export function kitFrame(value?: string, receipt = false, broker = false, stamp?: string) {
	if (receipt || value === 'receipt') return 6;
	if (value === undefined) return 0;
	const pipe = pipeFrame(value);
	if (pipe !== undefined) return pipe;
	if (value === 'feed page') return feedPage;
	if (value === 'headline edition') return headlineEdition;
	// A job class and a kit bitset can both be '3'. A production ticket
	// carries the requested preview or complete model, never a parts mask.
	if (broker) return value === '0' ? 8 : value === '3' ? 11 : 7;
	if (value === 'rocket') return 11;
	if (value === 'tank') return 12;
	if (value === 'engine') return 13;
	if (value === 'cone') return carrier[0];
	if (value === 'nozzle') return 4;
	if (value === 'plan') return 21;
	if (value.startsWith('plan:')) {
		const keys = Number(value.slice(value.lastIndexOf(':') + 1));
		return (value.startsWith('plan:engine:') ? 25 : 21) + (Number.isInteger(keys) ? Math.max(0, Math.min(3, keys)) : 0);
	}
	if (value.startsWith('row:')) return coneFrame(value);
	const insert = kitInsert(Number(value), stamp === undefined ? undefined : Number(stamp));
	return insert === undefined ? 7 : carrier[insert];
}
