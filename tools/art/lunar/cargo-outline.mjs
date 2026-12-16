// Contact ink lives on the art grid. A one-pixel rim fades through a second
// pixel. Take the strongest sample so concave corners don't pool black ink.
// On a lift the load alone casts the outline, leaving the post unoutlined.
export const outlineRadius = 2;
// Index by squared distance on a 5 × 5 stencil.
const opacity = [0, 186, 109, 0, 35, 18, 0, 0, 0];

export function outlineCargo(image, load = image) {
	const { width, height, data } = image;
	// A lift's foot is the fixed clipping plane throughout its travel.
	let limit = width * height;
	if (load !== image) {
		while (limit > 0 && !data[4 * limit - 1]) limit--;
		limit = Math.ceil(limit / width) * width;
	}
	const ink = new Uint8Array(width * height);
	for (let y = 0; y < height; y++)
		for (let x = 0; x < width; x++) {
			if (!load.data[4 * (y * width + x) + 3]) continue;
			if (x < outlineRadius || y < outlineRadius || x >= width - outlineRadius || y >= height - outlineRadius)
				throw new Error('Cargo outline clipped');
			for (let dy = -outlineRadius; dy <= outlineRadius; dy++)
				for (let dx = -outlineRadius; dx <= outlineRadius; dx++) {
					const alpha = opacity[dx * dx + dy * dy];
					if (!alpha) continue;
					const at = (y + dy) * width + x + dx;
					ink[at] = Math.max(ink[at], Math.round(alpha * (1 + 0.1 * dy)));
				}
		}
	for (let i = 0; i < limit; i++) {
		if (!ink[i] || load.data[i * 4 + 3]) continue;
		const p = i * 4;
		if (!data[p + 3]) data.set([3, 5, 8, ink[i]], p);
		else {
			// The load casts a lighter shadow where it meets its metal support.
			for (let c = p; c < p + 3; c++) data[c] = Math.round(data[c] * (1 - ink[i] / 510));
		}
	}
	return image;
}
