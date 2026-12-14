export interface TitleGrid {
	unit: number;
	compact: boolean;
	wordmark: number;
	floor: number;
	footer: number;
	smallMoon: boolean;
}

// Dimensions here are in art pixels. Select a native raster before applying the
// same integer physical scale to every layer, including on fractional-DPR displays.
function titleGrid(width: number, height: number, unit: number): TitleGrid {
	const available = Math.min(width, height * 1.29);
	const wordmark = [1088, 832, 640, 448, 360, 304].find(size => size <= available) ?? 304;
	const compact = width < height * 1.04;
	// Leave the bottom row clear for the controls. Only the crane's
	// hanging fiber continues through it.
	const footer = compact && width * unit <= 720 ? 0 : Math.round((height * unit <= 600 ? 36 : 50) / unit);
	const bounds = compact ? (height * 0.345 - footer) * 1.78 : (height * 0.365 - footer) * 4.2;
	const floor = alignedSpan(Math.max(1, Math.round(Math.min(width * (compact ? 1 : 0.97), bounds))), unit);
	return { unit, wordmark, floor, footer, compact, smallMoon: height < 615 };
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
export function alignedSpan(span: number, unit: number) {
	let best = span;
	let error = Infinity;
	for (let n = span; n < span + 32; n++) {
		const drift = Math.abs(n * unit - Math.round(n * unit));
		if (drift < 0.001) return n;
		if (drift < error) {
			best = n;
			error = drift;
		}
	}
	return best;
}
