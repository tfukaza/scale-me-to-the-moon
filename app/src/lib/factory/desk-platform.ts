import { groundOffset } from '../pallet/works/workshop-camera';
import { crateStamp } from './lunar-crates';
import { machineSprites } from './machine-sprites';
import { moduleArt, paintService, serviceArt, serviceCell as cell } from '../pallet/works/service-grid';
import { intakeShutterArt } from '../pallet/works/grid-floor';
import { serviceSteps } from './desk-stroke';
import { roofAssets, roofRenderer } from './open-roof';
import { standardHost } from '../pallet/works/service-lanes';

/** Every Node.js host stands on the module platform. */
const deskArt = [...new Set([...serviceArt, ...roofAssets])];
export { deskArt as serviceArt };
const roofs = new WeakMap<Map<string, HTMLImageElement>, ReturnType<typeof roofRenderer>>();
// Workshop coordinates identify the feet. The service painter takes the
// registered sprite anchor below those feet, as it does on the main floor.
export const serviceCell = { ...cell, y: cell.y - groundOffset };
export const crateStrip = '/lunar/crate-strip.png';
const loads = new WeakMap<HTMLImageElement, HTMLCanvasElement[]>();
export function deskCarrier(sheet: HTMLImageElement, stroke: number) {
	let pair = loads.get(sheet);
	if (!pair) {
		pair = [crateStamp(sheet, 'reply'), crateStamp(sheet, 'request')];
		loads.set(sheet, pair);
	}
	return pair[Number(stroke > serviceSteps + 1)];
}
export const platformModels = new Set<string>();
export const platformPreviews = new Set<string>();
for (const sprite of machineSprites) {
	if (!sprite.platform) continue;
	platformModels.add(sprite.model);
	platformPreviews.add(sprite.url);
}

export function drawDeskPlatform(c: CanvasRenderingContext2D, images: Map<string, HTMLImageElement>,
	x: number, y: number, stroke = 0, alarm = false, beltPhase = -1, waiting = 0) {
	let roof = roofs.get(images);
	if (!roof) roofs.set(images, roof = roofRenderer(url => images.get(url)));
	if (roof(c, Math.round(x), Math.round(y), 0, true, standardHost, undefined, beltPhase, alarm)) return;
	const atlas = images.get(moduleArt);
	const frame = stroke ? 1 + (stroke - 1) % (serviceSteps + 1) : 0;
	const crates = images.get(crateStrip);
	if (atlas) paintService(c, { atlas, shutters: images.get(intakeShutterArt) }, Math.round(x), Math.round(y) + groundOffset,
		frame ? (frame - 1) / serviceSteps : -1, false, alarm, stroke && crates ? deskCarrier(crates, stroke) : undefined,
		undefined, undefined, undefined, false, 1, beltPhase, waiting);
}
