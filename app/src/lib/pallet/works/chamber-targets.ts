import { spriteHit } from './sprite-hit';
import { toolCenter } from './chamber-mounts';

// Mirror the actual rear housing, moving parts and near cheek. Give
// each layer the same native registration as its painted atlas crop.
// The transparent button itself stays available to keyboard navigation.
class Surface {
	private image?: HTMLImageElement;
	private sx = 0;
	private sy = 0;
	private w = 0;
	private h = 0;
	private x = 0;
	private y = 0;
	private shape?: HTMLSpanElement;

	constructor(readonly depth: number) {}

	attach(parent: HTMLElement) {
		const el = this.shape = document.createElement('span');
		el.setAttribute('aria-hidden', 'true');
		el.style.cssText = 'position:absolute;pointer-events:auto;transform-origin:0 0;transform:scale(var(--pitch));z-index:' + this.depth;
		parent.append(el);
		this.refresh();
		return () => {
			el.remove();
			if (el === this.shape) this.shape = undefined;
		};
	}

	at(image: HTMLImageElement, sx: number, sy: number, w: number, h: number, x: number, y: number) {
		if (this.image === image && this.sx === sx && this.sy === sy && this.w === w && this.h === h &&
			this.x === x && this.y === y) return;
		this.image = image;
		this.sx = sx;
		this.sy = sy;
		this.w = w;
		this.h = h;
		this.x = x;
		this.y = y;
		this.refresh();
	}

	clear() {
		if (!this.image) return;
		this.image = undefined;
		this.refresh();
	}

	private refresh() {
		const el = this.shape;
		if (!el) return;
		el.hidden = !this.image;
		if (!this.image) return;
		el.style.left = 'calc(50% + ' + this.x + ' * var(--art-unit))';
		el.style.top = 'calc(50% + ' + (this.y + toolCenter) + ' * var(--art-unit))';
		el.style.width = this.w + 'px';
		el.style.height = this.h + 'px';
		el.style.clipPath = spriteHit(this.image, this.sx, this.sy, this.w, this.h);
	}
}

export class ChamberTarget {
	readonly rear;
	readonly front;
	readonly fitting;
	readonly joint;
	constructor(tile: number) {
		const back = 1 + tile * 2, front = 9 + tile * 3;
		this.rear = [new Surface(back), new Surface(back + 1)];
		this.front = [new Surface(front), new Surface(front + 1)];
		this.fitting = new Surface(front + 2);
		this.joint = [new Surface(7), new Surface(18)];
	}

	readonly attach = (button: HTMLElement) => {
		const layers = [...this.rear, ...this.front, this.fitting, ...this.joint];
		const remove = layers.map(layer => layer.attach(button));
		return () => { for (const detach of remove) detach(); };
	};
}
