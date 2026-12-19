// A perforated tape store. Each reader has a file, an independent
// pickup slide and a covered outgoing lift. One deck axis per shaft.
import * as T from 'three';
import { releaseFrame } from './models.js';
import { projectPoint } from './infrastructure.js';
import { dark, iron, pewter, nickel, ivory, mint, lamp, tau } from './mechanics.js';
import { finish } from './clockwork.js';
import { hoist } from './pallet-fittings.js';
import { atAxis } from './pallet-cutaway.js';

const navy = 0x2b5064, red = 0xb94332, brass = 0xb88052, straw = 0xffc85e;
const milk = finish(0xfffae9).clone();
milk.metalness = 0;
milk.emissive.setHex(0x645e52);
const pitch = 24 * Math.SQRT2;
const bays = [-pitch / 2, pitch / 2];
const feed = 26, bed = 24;
export const seats = bays.map(x => projectPoint(x, feed, bed));

function base(m) {
	m.plate(70, 6, dark, 2);
	m.plate(85, 8, pewter, 2);
	m.plate(86, 10, iron, 10);
	m.plate(87, 20, navy, 2);
	m.plate(86, 22, nickel, 1);
	m.plate(84, 23, dark, 1);
	m.block(0, -28, 24, 76, 20, 8, navy);
	for (const d of [-1,1]) {
		for (let k = -25; k <= 25; k += 5) {
			m.block(d * 43.2, k, 12, 1, 2, 6, pewter);
			m.block(k, d * 43.2, 12, 2, 1, 6, pewter);
		}
		m.block(d * 29, -26, 32, 11, 11, 16, iron);
		m.tube([[d * 29,-20,39],[d * 29,-13,39],[d * 32,-8,30],[d * 32,-5,27]], 1.8, brass);
	}
	m.block(-6, -32, 32, 42, 8, 30, iron);
	m.block(-6, -34, 62, 41, 5, 7, pewter);
	m.block(-6, -35, 69, 41, 3, 1, nickel);
	// A pair of perforated feeds link the tape path to the two files.
	for (const x of bays) {
		m.block(x, -14, 24, 22, 24, 9, pewter);
		m.block(x, -14, 33, 15, 21, 1.1, ivory);
		for (let i = 0; i < 4; i++) {
			m.block(x, -21 + i * 5, 34.1, i % 2 ? 4 : 7, 1.6, 0.4, iron);
			for (const d of [-6, 6]) m.block(x+d, -21 + i * 5, 34.1, 1.5, 1.4, 0.4, brass);
		}
		m.block(x, 2, 24, 31, 15, 7, iron);
		m.block(x, 2, 31, 30, 14, 1.5, pewter);
		m.block(x, 2, 32.5, 26, 6, 0.8, dark);
		m.strut([x-13,-1,34],[x+13,-1,34], 1.5, nickel);
		for (const d of [-1,1]) {
			m.block(x + d * 13, feed, 24, 2.4, 27, 1.4, nickel);
			m.block(x + d * 14, 4, 32, 3, 6, 8, navy);
		}
	}
}

// Four ring guides around the log hub. Eccentric brass pins make the
// drive's direction readable even at a quarter revolution per advance.
const guides = [[-16,76,9],[10,67,11],[10,41,11],[-16,33,9]];
function ring(r) {
	const s = new T.Shape();
	s.absarc(0,0,r,0,tau);
	return s;
}
function drive(m, phase) {
	const angle = tau * phase;
	for (const [x,h] of guides)
		m.strut([-16,-25,55], [x,-25,h], 3, pewter);
	m.shaft(-16,-30,55,12,9,dark);
	m.shaft(-16,-21,55,11,3,ivory);
	m.shaft(-16,-18,55,7,1.5,iron);
	m.shaft(-16,-16.5,55,4,1,nickel);
	for (const [x,h,r] of guides) {
		m.shaft(x,-32,h,r,2,iron);
		m.shaft(x,-30,h,r-1,9,dark);
		const wheel = ring(r);
		for (let j=0;j<4;j++) {
			const a = tau*j/4 + angle;
			const hole = new T.Path();
			hole.absarc(Math.cos(a)*r*0.61,Math.sin(a)*r*0.61,r*0.227,0,tau);
			wheel.holes.push(hole);
		}
		m.profile(wheel, x,-21,h,2.4,ivory);
		m.shaft(x,-18.6,h,3,2,navy);
		m.shaft(x,-16.6,h,1.4,1,nickel);
		m.shaft(x+Math.cos(angle+0.79)*r*0.7,-18.5,h+Math.sin(angle+0.79)*r*0.7,1.65,1.3,brass);
	}
	m.tube([[-24,-22,33],[-24,-22,76],[-16,-22,84],[10,-22,77],[20,-22,67],[20,-22,41],
		[10,-22,31],[-16,-22,25],[-24,-22,33]], 1.1, brass);
	// The biased take-up shoe travels on its own nickel rails.
	const pull = 3 * (1 - Math.cos(angle));
	for (const y of [50,58]) m.strut([16,-24,y],[38,-24,y],1.4,nickel);
	m.block(25+pull,-21,47,7,9,14,navy);
	m.block(21+pull,-21,48,2,8,12,nickel);
	m.shaft(25+pull,-16,54,2.2,1,brass);
}

function latch(m, pose) {
	const lift = [0,2,5,9,13,15,13,12,12,2,6,10,14,15,13,12][pose];
	m.block(31,-31,46,15,12,16,navy);
	m.block(31,-31,62,16,13,2,nickel);
	for (const x of [27,35]) m.post(x,-28,64,1.6,lift+1,pewter);
	m.block(31,-27,65+lift,17,6,11,iron);
	m.block(31,-23.7,66+lift,15,1.1,9,!pose ? pewter : red);
	if (!pose) m.block(31,-22.9,70,9,0.6,1.6,ivory);
	else if (pose >= 9) {
		// The tape ran past this entry. Twin chevrons stay up over
		// the retained sheet, distinct from the red expiry knife.
		m.box(31,-22.9,66.17+lift,14.75,1,8.6,lamp(straw));
		for (const x of [25.5,31.5])
			for (const sign of [-1,1])
				m.strut([x,-21.9,70.5+lift+sign*3.1],[x+3.8,-21.9,70.5+lift],1.15,dark);
	} else if (pose === 8) {
		for (const sign of [-1,1])
			m.strut([27,-22.5,70.5+lift+sign*3],[35,-22.5,70.5+lift-sign*3],1.1,ivory);
	} else {
		m.box(31,-22.9,66.1+lift,14,1,8.5,lamp(straw));
		for (const x of [28,34]) m.block(x,-22,67+lift,2,1,6,iron);
	}
}

function receipt(m, edition, h) {
	const top = 33 + h * 2;
	m.box(0, 2, 33, 22, 1.7, top-33, milk);
	m.block(0, 3, Math.max(33,top-4), 22, 0.7, Math.min(4,h*2) - 0.16, edition ? 0xb85c38 : 0x397992);
	for (const sign of edition ? [-1, 1] : [0])
		m.block(sign*2.5, 3.6, top-1.9, 2.8, 0.6, 1.6, ivory);
	for (let j=0;j<5;j++) {
		const y = top-7-4*j;
		if (y < 33) break;
		m.block(j%2 ? -2 : 0, 3, y, j%2 ? 8 : 12, 0.7, 1.5, iron);
		for (const x of [-9,9]) m.block(x, 3, y, 1.5, 0.7, 1.6, brass);
	}
}

// Nickel scan head and separate drop knife. The file stays seated on
// pickup. Only the knife can pull it below the brass mouth.
function shoe(m, x, pose) {
	const cut = pose > 10;
	const step = cut ? pose-11 : pose;
	const rise = cut ? 0 : step*2;
	m.block(x, 8, 28, 31, 5, 6, navy);
	m.strut([x-13,5,34],[x+13,5,34],1.5,brass);
	for (const sign of [-1,1]) {
		const u = x+sign*13;
		m.post(u,7,34,1.2,3+rise,nickel);
		m.block(u,7,36+rise,4,5,4,iron);
	}
	m.block(x,7,35+rise,27,3,2.8,cut ? red : pewter);
	if (cut) {
		const knife = x - 11 + step * 4.4;
		m.block(knife,6,34,5,6,8,red);
		m.block(knife,9.2,35,3,1,6,ivory);
		m.box(knife,6,42,5,6,1,lamp(0xff693d));
	}
	else if (pose) m.box(x,8.6,36+rise,24,1,1.5,lamp(mint));
}
function lens(m,x,light) {
	m.block(x,40,21,24,4,5,navy);
	m.block(x,40,26,23,4,0.9,nickel);
	m.box(x,42.2,23,17,1,2.6,light ? lamp(light) : dark);
}

export function deskLog(m,q) {
	base(m);
	drive(m,q.travel);
	latch(m,q.gap ? 8 : 0);
	const tool = atAxis(m,false);
	for (const x of bays) {
		shoe(m,x,0);
		lens(m,x,0);
		hoist({ box: (u,v,h,...dims) => tool.box(x+u,feed+v,bed+h,...dims) },0);
	}
	return [31,-27,76];
}

export function logFrame(layer, pose, reverse) {
	return releaseFrame((m,count,move,scene) => {
		const start = count();
		if (layer === 'base') base(m);
		else if (layer === 'drive') drive(m,pose/16);
		else if (layer === 'latch') latch(m,pose);
		else if (layer === 'shoe') shoe(m,0,pose);
		else if (layer === 'lens') lens(m,0,pose);
		else receipt(m,layer === 'revised',pose+1);
		for (let i=start;i<count();i++) scene.children[i].renderOrder = reverse ? count()-i : i;
	},160,176,80,122,6).data;
}

export const files = bays.map(x=>projectPoint(x,0,0));
