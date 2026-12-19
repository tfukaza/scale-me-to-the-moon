export interface TitleGrid {
	unit: number;
	compact: boolean;
	wordmark: number;
	floor: number;
}

// Native art pixels relative to the back corner of the title deck.
const portraitView = { width: 1728, height: 752, top: -80 };
const landscapeView = { width: 2446, height: 508, top: 266 };

export function titleCamera(compact: boolean) {
	return compact ? portraitView : landscapeView;
}

// Dimensions here are in art pixels. Select a native raster before applying the
// same integer physical scale to every layer, including on fractional-DPR displays.
function titleGrid(width: number, height: number, unit: number): TitleGrid {
	const available = Math.min(width, height * 1.29);
	const wordmark = [1088, 832, 640, 448, 360, 304].find(size => size <= available) ?? 304;
	const compact = width < height * 1.04;
	// The front of the station runs off the bottom of the title screen.
	const camera = titleCamera(compact);
	const bounds = (height * (compact ? 0.32 : 0.35) * camera.width) / camera.height;
	const floor = alignedSpan(Math.max(1, Math.round(Math.min(width, bounds))), unit);
	return { unit, wordmark, floor, compact };
}

export function pixelDensity(element: HTMLElement, setTitle?: (grid: TitleGrid) => void) {
	let query: MediaQueryList;
	function update() {
		const dpr = devicePixelRatio || 1;
		const width = element.clientWidth;
		const height = element.clientHeight;
		const scale = setTitle ? Math.min(width / 360, height / 855) : 1;
		const pixels = Math.round(scale * dpr);
		const unit = Math.max(1, setTitle ? Math.min(pixels, Math.floor(width * dpr / 304)) : pixels) / dpr;
		element.style.setProperty('--art-unit', unit + 'px');
		element.style.setProperty('--icon-step', 9 / dpr + 'px');
		element.style.setProperty('--physical-pixel', 1 / dpr + 'px');
		setTitle?.(titleGrid(Math.floor(width / unit), Math.floor(height / unit), unit));
		query?.removeEventListener('change', update);
		query = matchMedia('(resolution: ' + dpr + 'dppx)');
		query.addEventListener('change', update, { once: true });
	}
	update();
	const observer = setTitle ? new ResizeObserver(update) : undefined;
	observer?.observe(element);
	return {
		destroy() {
			observer?.disconnect();
			query.removeEventListener('change', update);
		},
	};
}

// Browsers can round the CSS box before scaling it to device pixels.
// Pad the world with empty rows/columns until both grids meet. This
// keeps the whole canvas on one pitch, even at 1.25x and 1.5x DPR.
export function alignedSpan(span: number, unit: number, direction: 1 | -1 = 1) {
	let best = span;
	let error = Infinity;
	for (let offset = 0; offset < 32; offset++) {
		const n = span + direction * offset;
		if (n < 1) break;
		const drift = Math.abs(n * unit - Math.round(n * unit));
		if (drift < 0.001) return n;
		if (drift < error) {
			best = n;
			error = drift;
		}
	}
	return best;
}

/** Keep the normal padding when it fits. Otherwise align inside the viewport. */
export function fittedSpan(width: number, unit: number) {
	const limit = Math.max(1, Math.floor(width / unit));
	const padded = alignedSpan(Math.max(1, limit - 1), unit);
	return padded <= limit ? padded : alignedSpan(limit, unit, -1);
}
