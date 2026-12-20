import type { ColorGlyph } from './pixel-icons';

// Seven-pixel control faces with a one-pixel breathing space on each side.
// Rows are binary masks, most-significant pixel on the left.
const faces = {
	Music: [15, 9, 9, 9, 57, 59, 3],
	Speaker: [8, 25, 58, 122, 58, 25, 8],
	Plus: [8, 8, 8, 127, 8, 8, 8],
	Minus: [0, 0, 0, 127, 0, 0, 0],
	X: [65, 34, 20, 8, 20, 34, 65],
	Check: [0, 1, 2, 68, 40, 16, 0],
	Menu: [0, 127, 0, 127, 0, 127, 0],
	Play: [64, 96, 120, 126, 120, 96, 64],
	Pause: [0, 54, 54, 54, 54, 54, 0],
	Replay: [4, 126, 68, 65, 17, 63, 16],
	StepForward: [65, 97, 113, 121, 113, 97, 65],
	FastForward: [72, 108, 126, 127, 126, 108, 72],
	ArrowRight: [8, 4, 2, 127, 2, 4, 8],
	ArrowLeft: [8, 16, 32, 127, 32, 16, 8],
	ArrowUpRight: [63, 3, 5, 9, 16, 32, 64],
	ChevronRight: [16, 8, 4, 2, 4, 8, 16],
	ChevronLeft: [4, 8, 16, 32, 16, 8, 4],
	Search: [56, 68, 68, 68, 56, 6, 3],
	ZoomIn: [56, 84, 124, 84, 56, 6, 3],
	Tag: [120, 68, 82, 65, 34, 20, 8],
	Blocked: [28, 34, 69, 73, 81, 34, 28],
	Edge: [1, 9, 5, 125, 5, 9, 1],
	Scan: [99, 65, 0, 8, 0, 65, 99],
	Maximize: [119, 65, 65, 0, 65, 65, 119],
	Minimize: [0, 34, 54, 0, 54, 34, 0],
	Crosshair: [8, 28, 34, 107, 34, 28, 8],
	RotateCcw: [28, 34, 65, 112, 65, 34, 28],
	Undo: [16, 48, 126, 49, 17, 1, 14],
	Activity: [0, 16, 20, 20, 107, 8, 0],
	Timer: [28, 8, 62, 73, 77, 65, 62],
	Clock3: [62, 73, 73, 79, 65, 65, 62],
	Radio: [34, 65, 73, 8, 8, 20, 34],
	Infinity: [0, 0, 54, 73, 73, 54, 0],
	BookOpen: [0, 119, 93, 73, 73, 119, 8],
	Pencil: [3, 5, 10, 20, 40, 80, 96],
	ShoppingBag: [28, 20, 127, 85, 65, 65, 127],
	Film: [127, 85, 127, 65, 127, 85, 127],
	Video: [0, 120, 123, 125, 123, 120, 0],
	FileText: [120, 76, 126, 64, 92, 64, 126],
	Receipt: [62, 34, 62, 38, 62, 62, 42],
	Newspaper: [126, 66, 122, 75, 123, 67, 127],
	Link2: [14, 17, 37, 8, 82, 68, 56],
	Cable: [96, 112, 48, 8, 6, 7, 3],
	Users: [52, 52, 0, 122, 125, 69, 69],
	ReaderPortrait: [28, 54, 127, 85, 62, 28, 119],
	AuthorPortrait: [30, 63, 54, 42, 28, 62, 107],
	ShopperPortrait: [28, 62, 33, 85, 62, 28, 107],
	MerchantPortrait: [62, 65, 127, 42, 62, 28, 119],
	Database: [62, 65, 127, 65, 127, 65, 62],
	Server: [127, 65, 95, 0, 127, 65, 95],
	Building: [8, 28, 62, 127, 65, 73, 127],
	Cpu: [42, 127, 99, 119, 99, 127, 42],
	Layers3: [8, 54, 65, 62, 65, 62, 28],
	Boxes: [28, 20, 28, 0, 119, 85, 119],
	Coins: [30, 33, 63, 97, 127, 66, 60],
	Wallet: [62, 64, 126, 67, 77, 67, 126],
	Trash2: [28, 127, 34, 42, 42, 34, 62],
	ShieldCheck: [8, 119, 65, 69, 89, 34, 28],
	PatchPanel: [62, 65, 85, 65, 85, 65, 62],
	Fabric: [42, 127, 42, 127, 42, 127, 42],
	Workflow: [112, 80, 112, 16, 31, 5, 7],
	GitBranch: [34, 34, 38, 40, 48, 32, 32],
	Route: [99, 69, 67, 62, 64, 65, 63],
	Pin: [28, 34, 42, 34, 28, 8, 8],
	Shuffle: [3, 101, 18, 8, 18, 101, 3],
	LogOut: [112, 68, 66, 95, 66, 68, 112],
} as const;

type MonoGlyph = keyof typeof faces;
// Names with a colour face in pixel-icons.ts draw that face. The rest draw the mask.
export type Glyph = MonoGlyph | ColorGlyph;
function outline(rows: readonly number[]) {
	let path = '';
	rows.forEach((row, y) => {
		for (let x = 0; x < 7; x++) {
			if (row & (64 >> x)) path += 'M' + (x + 1) + ' ' + (y + 1) + 'h1v1h-1z';
		}
	});
	return path;
}
export const glyphPath = Object.fromEntries(
	Object.entries(faces).map(([name, rows]) => [name, outline(rows)]),
) as Record<MonoGlyph, string>;
