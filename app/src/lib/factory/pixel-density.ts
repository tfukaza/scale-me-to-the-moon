// A native art pixel occupies a whole number of physical pixels, including on
// fractional-DPR displays. Keep these variables local to the playable screens.
export function pixelDensity(element: HTMLElement) {
	let query: MediaQueryList;
	function update() {
		const dpr = devicePixelRatio || 1;
		const unit = Math.max(1, Math.round(dpr)) / dpr;
		element.style.setProperty('--art-unit', unit + 'px');
		element.style.setProperty('--icon-step', 9 / dpr + 'px');
		element.style.setProperty('--physical-pixel', 1 / dpr + 'px');
		query = matchMedia('(resolution: ' + dpr + 'dppx)');
		query.addEventListener('change', update, { once: true });
	}
	update();
	return {
		destroy() {
			query.removeEventListener('change', update);
		},
	};
}
