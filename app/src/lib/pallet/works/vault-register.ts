import { pixelDigits } from '../../factory/traffic-playback';
import { stamp } from '../cargo';
import { vaultMounts, type VaultMounts } from '../vault-mounts';
import type { PairedTrace } from './paired-trace';
import type { StationView } from './playback';
import { groundOffset } from '$lib/render/workshop-camera';
import atlas from './vault-register.json';

export const registerArt = '/machines/vault-register.png';
export const registerFrame = atlas.register[0];

/** A disconnected primary retains its grant until expiry. Early promotion
 * leaves two keys engaged. Both sockets show the conflict for its duration. */
export function switchFrame(pair: PairedTrace, pad: number) {
	const primary = pad === pair.writer;
	const secondary = pad === pair.replica;
	if (!primary && !secondary) return;
	const promoted = pair.state === 'promoted';
	const retained = pair.leaseLeft > 0;
	const engaged = primary ? pair.state === 'writer' || retained : promoted;
	return atlas.switch[!engaged ? 0 : retained && promoted ? 2 : 1];
}

type Pen = CanvasRenderingContext2D;

// A failed vault is solid steel. Composite before dimming, so the rear
// cable can't show through its walls, hoist and surviving contents.
const center = { x: 80, y: 122 + groundOffset };
export const localVault = vaultMounts(center);
let layer: Pen | undefined;
export function unlitVault() {
	if (!layer) {
		const canvas = document.createElement('canvas');
		canvas.width = 160;
		canvas.height = 176;
		layer = canvas.getContext('2d')!;
		layer.imageSmoothingEnabled = false;
	}
	layer.clearRect(0, 0, layer.canvas.width, layer.canvas.height);
	return layer;
}
export function shadeVault(c: Pen, body: Pen, mounts: VaultMounts) {
	body.globalCompositeOperation = 'source-atop';
	body.fillStyle = '#101d2a';
	body.globalAlpha = 1 - c.globalAlpha;
	body.fillRect(0, 0, body.canvas.width, body.canvas.height);
	body.globalAlpha = 1;
	body.globalCompositeOperation = 'source-over';
	c.globalAlpha = 1;
	c.drawImage(body.canvas, mounts.pivot.x - center.x, mounts.pivot.y - center.y);
}

// Dials are milled in pairs at the wall's pitch. The two numerals inside
// a dial stay upright. Use the registered readout centres from the bake.
function numeral(c: Pen, x: number, y: number, n: number, address: boolean) {
	if (!Number.isSafeInteger(n) || n < 0) return;
	const s = String(n);
	const scale = s.length > 1 ? 1 : 2;
	const start = x - Math.floor(((s.length + 1) * 4 - 1) * scale / 2);
	const top = y - (scale === 2 ? 5 : 3);
	if (address) {
		// The crossbars extend past both uprights so # never reads as H.
		c.fillRect(start - scale, top + scale, 4 * scale, scale);
		c.fillRect(start - scale, top + 3 * scale, 4 * scale, scale);
		c.fillRect(start - 1, top, scale, 5 * scale);
		c.fillRect(start + 2 * scale - 1, top, scale, 5 * scale);
	} else {
		c.fillRect(start, top + scale, scale, 3 * scale);
		c.fillRect(start + scale, top + 4 * scale, scale, scale);
		c.fillRect(start + 2 * scale, top + scale, scale, 3 * scale);
	}
	pixelDigits(c, s, start + 4 * scale, top, scale);
}

/** Show only the rows physically mounted now, including a previous edition
 * during a write. Compare by address, never by pocket or request order. */
export function vaultRegister(
	c: Pen,
	art: HTMLImageElement,
	mounts: VaultMounts,
	pair: PairedTrace,
	self: StationView,
	peer: StationView,
) {
	const key = switchFrame(pair, self.indexOnDeck);
	if (!key) return;
	const { x, y } = mounts.pivot;
	const ink = c.fillStyle;
	stamp(c, art, x, y, registerFrame);
	stamp(c, art, x, y, key);
	for (let i = 0; i < atlas.dials.length; i++) {
		const record = self.exposedShelf[i];
		if (!record) continue;
		const [address, version] = atlas.dials[i];
		const selected = record.key === pair.key;
		const other = peer.exposedShelf[peer.exposedRow(record.key)];
		const level = other && record.version - other.version;
		c.fillStyle = selected ? '#ffda79' : '#b6c7cc';
		numeral(c, x + address[0], y - groundOffset + address[1], record.key + 1, true);
		c.fillStyle = !other || self.loss || peer.loss ? '#d9d9ca'
			: level === 0 ? '#7af6cc' : level > 0 ? '#ffb567' : '#f8f2d9';
		numeral(c, x + version[0], y - groundOffset + version[1], record.version, false);
	}
	c.fillStyle = ink;
}
