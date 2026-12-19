/** One bounded set of click targets per physical queue. The rail
 * reports actual carton positions, including simultaneous departures. */
export function cartonContacts(pad: number, places: number) {
	// Roller positions already account for turns, gate drops and a batch
	// leaving together. Pick what was actually drawn, in reverse paint order.
	const contacts = Array.from({ length: places * 2 },
		() => ({ id: 0, x: 0, y: 0 }));
	let visible = 0;
	function mount(id: number, x: number, y: number) {
		if (visible === contacts.length) return;
		const p = contacts[visible++];
		p.id = id;
		p.x = Math.round(x);
		p.y = Math.round(y) - 6;
	}
	function pick(x: number, y: number) {
		let best = 16 * 16, id: number | undefined;
		for (let i = visible - 1; i >= 0; i--) {
			const p = contacts[i];
			const d = (p.x - x) ** 2 + (p.y - y) ** 2;
			if (d < best) {
				id = p.id;
				best = d;
			}
		}
		return id;
	}
	function select(canvas: HTMLCanvasElement, event: MouseEvent) {
		if (!event.detail) return;
		const rect = canvas.getBoundingClientRect();
		return pick((event.clientX - rect.left) * canvas.width / rect.width,
			(event.clientY - rect.top) * canvas.height / rect.height);
	}
	return { pad, mount, select, clear: () => { visible = 0; } };
}
