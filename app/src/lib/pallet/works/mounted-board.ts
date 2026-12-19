import { alignedSpan } from '../../factory/pixel-density';

/** Align the deck, transparent paint margin and shared sky on one display
 * pixel grid. Only the outer bleed may overhang the available space. */
export function mountBoard(
	field: HTMLElement, deck: HTMLElement, canvas: HTMLCanvasElement,
	view: { w: number; h: number; trimX: number; trimY: number },
	repaint: () => void,
	onalign: (canvas: HTMLCanvasElement, pitch: number) => void,
) {
	function align() {
		const ratio = devicePixelRatio || 1;
		const scale = Math.min((field.clientWidth + view.trimX) / view.w, (field.clientHeight + view.trimY) / view.h);
		const pitch = Math.max(1, Math.floor(scale * ratio)) / ratio;
		const w = alignedSpan(view.w, pitch), h = alignedSpan(view.h, pitch);
		if (canvas.width !== w || canvas.height !== h) {
			canvas.width = w;
			canvas.height = h;
			repaint();
		}
		canvas.style.width = w * pitch + 'px';
		canvas.style.height = h * pitch + 'px';
		deck.style.width = view.w * pitch + 'px';
		deck.style.height = view.h * pitch + 'px';
		deck.style.left = deck.style.top = '';
		const bounds = deck.getBoundingClientRect();
		const step = alignedSpan(1, ratio);
		const snap = (n: number) => Math.round(n / step) * step - n + 'px';
		deck.style.left = snap(bounds.x + scrollX);
		deck.style.top = snap(bounds.y + scrollY);
		onalign(canvas, pitch);
	}
	const observer = new ResizeObserver(align);
	observer.observe(field);
	observer.observe(field.parentElement!);
	window.addEventListener('resize', align);
	align();
	return () => {
		observer.disconnect();
		window.removeEventListener('resize', align);
	};
}
