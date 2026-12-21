import { postgresVault } from './postgres-vault.js';
import { assemble } from './assembly.js';
import { nodeRack, nodeLoop, sqlite } from './guestbook.js';
import {
	foundation,
	fiber,
	links,
	pedestal,
	sqliteMount,
	rabbitLift,
	rimHeight,
	queueSlots,
	gatePose,
} from './infrastructure.js';
import { clockwork, finish, conveyorRim, rollerGate } from './clockwork.js';
import { mechanism } from './mechanics.js';
import { shortCrane } from "./short.js"; import { celery } from './dispatch.js';
import { crane } from './crane.js';
import { bearing, rig } from './crane-rig.js';
import * as T from 'three';

const scene = new T.Scene();
const camera = new T.OrthographicCamera(-80, 80, 110, -50, 0.1, 1000);
const tilt = Math.asin(14 / 24);
camera.position.set(100, Math.SQRT2 * 100 * Math.tan(tilt), 100);
camera.lookAt(0, 0, 0);
// Widen the frustum without changing the physical size of an art pixel.
const craneCamera = new T.OrthographicCamera(
	-rig.origin[0],
	rig.width - rig.origin[0],
	rig.origin[1],
	rig.origin[1] - rig.height - rig.tail.height,
	0.1,
	1500,
);
craneCamera.position.copy(camera.position).multiplyScalar(3);
craneCamera.lookAt(0, 0, 0);
const renderer = new T.WebGLRenderer({ alpha: true, preserveDrawingBuffer: true });

renderer.shadowMap.enabled = true;
const sun = new T.DirectionalLight(0xfff5df, 2.65);
sun.position.set(-50, 120, 90);
sun.castShadow = true;
Object.assign(sun.shadow.camera, { left: -100, right: 100, top: 100, bottom: -100, far: 400 });
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.bias = -0.0004;
const sky = new T.HemisphereLight(0xd5e6ff, 0x958270, 1.5);
// A grazing light catches the rolled edges and the hardware on the shadow side.
const kick = new T.DirectionalLight(0xc9e5ff, 0.93);
kick.position.set(78, 62, -105);
const steel = 0x485565,
	rim = 0x899493,
	gold = 0xc69a55,
	ink = 0x202833;
const mats = new Map();
function part(geo, x, z, y, c) {
	if (c.isMaterial) mats.set(c, c);
	if (!mats.has(c))
		mats.set(
			c,
			new T.MeshStandardMaterial({
				color: c,
				roughness: 0.63,
				metalness: 0.14,
			}),
		);
	const m = new T.Mesh(geo, mats.get(c));
	m.position.set(x, y, z);
	m.castShadow = m.receiveShadow = true;
	scene.add(m);
	return m;
}
function box(x, z, y, w, d, h, c) {
	return part(new T.BoxGeometry(w, h, d), x, z, y + h / 2, c);
}
function drum(x, z, y, r, h, c) {
	return part(new T.CylinderGeometry(r, r, h, 32), x, z, y + h / 2, c);
}
function plate(size, h, c, depth = 2) {
	const a = size / 2,
		b = a - 4;
	const s = new T.Shape();
	s.moveTo(-b, -a);
	for (const [x, y] of [
		[-b, -a],
		[b, -a],
		[a, -b],
		[a, b],
		[b, a],
		[-b, a],
		[-a, b],
		[-a, -b],
	])
		s.lineTo(x, y);
	const m = part(new T.ExtrudeGeometry(s, { depth, bevelEnabled: false }), 0, 0, h, c);
	m.rotation.x = -Math.PI / 2;
}
function pipe(points, r, c) {
	part(
		new T.TubeGeometry(
			new T.CatmullRomCurve3(points.map(([x, z, y]) => new T.Vector3(x, y, z))),
			32,
			r,
			10,
			false,
		),
		0,
		0,
		0,
		c,
	);
}
function tipCrate(start, phase) {
	const q = new T.Quaternion().setFromAxisAngle(new T.Vector3(1, 0, 1).normalize(), (-phase * Math.PI) / 22);
	for (let i = start; i < scene.children.length; i++) {
		const m = scene.children[i];
		m.position.y -= 4;
		m.position.applyQuaternion(q);
		m.position.y += 4;
		m.quaternion.premultiply(q);
	}
}
const kit = { part, box, drum, plate, pipe };
// The preview composites its foundation separately. Clip only crate
// materials at the lip so the box can pass through the open well.
const clipped = new Map();
const wellPlane = new T.Plane(new T.Vector3(0, 1, 0), 0);
renderer.localClippingEnabled = true;
function crate(x, z, y, kind, scale = 1, tip = 0, floor, yaw = 0) {
	const first = scene.children.length;
	clockwork(kit, 'crate' + kind, 0);
	if (tip) tipCrate(first, tip);
	if (floor !== undefined) wellPlane.constant = -floor;
	const offset = new T.Vector3(x, y, z);
	const rotation = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), yaw);
	for (let i = first; i < scene.children.length; i++) {
		const m = scene.children[i];
		m.position.multiplyScalar(scale).applyQuaternion(rotation).add(offset);
		m.quaternion.premultiply(rotation);
		m.scale.multiplyScalar(scale);
		if (floor !== undefined && y < floor + 2) {
			if (!clipped.has(m.material)) {
				const material = m.material.clone();
				material.clippingPlanes = [wellPlane];
				material.clipShadows = true;
				clipped.set(m.material, material);
			}
			m.material = clipped.get(m.material);
		}
	}
}
const tools = mechanism({ ...kit, crate });
const matte = new T.MeshBasicMaterial({ color: 0 });

export function render(name, tier, phase, study = false, stepIndex) {
	// Reframe the taller gallery portrait only. Atlas layers share one camera.
	if (name === 'rabbitPriority') camera.setViewOffset(160, 160, -6, -15, 172, 172);
	else if (camera.view?.enabled) camera.clearViewOffset();
	const oversized = name === 'crane';
	const resolution = oversized ? rig.width * 8 : name.startsWith('tile') ? 640 : 1280;
	if (renderer.domElement.width !== resolution)
		renderer.setSize(resolution, oversized ? (rig.height + rig.tail.height) * 8 : resolution);
	for (const obj of scene.children) obj.geometry?.dispose();
	scene.clear();
	scene.add(sky, sun);
	if (resolution >= 1280) scene.add(kick);
	if (study) foundation(kit, finish);
	const base = scene.children.length;
	if (oversized) {
		tools.skid(0x763a38);
		const turntable = scene.children.length;
		const stages=[];
 crane(tools, phase,()=>stages.push(scene.children.length));
 stages.push(scene.children.length);
 for(let j=0;j<5;j++)for(let k=stages[j];k<stages[j+1];k++)scene.children[k].userData.stage=j;
		const up = new T.Vector3(0, 1, 0);
		for (let i = turntable; i < scene.children.length; i++) {
			scene.children[i].position.applyAxisAngle(up, bearing(phase));
			scene.children[i].rotateOnWorldAxis(up, bearing(phase));
		}
	} else if (name.startsWith('tile')) {
		box(0, 0, -1, 34, 34, 1, steel);
		box(0, 0, 0, 32, 32, 0.8, 0x394553);
		for (const side of ['E', 'S'])
			if (name.includes(side)) {
				const east = side === 'E';
				const rail = (t, h, w, d, color) =>
					box(east ? 16 : t, east ? t : 16, h, east ? 3 : w, east ? w : 3, d, color);
				rail(0, -17, 34, 17, ink);
				rail(0, -2, 34, 2, rim);
				rail(0, -14, 34, 2, steel);
				rail(0, -12, 4, 10, steel);
				rail(0, -8, 3, 3, gold);
			}
		for (const i of [-12, 12]) for (const j of [-12, 12]) drum(i, j, 0.8, 1, 0.5, steel);
	} else if (name === 'pad') {
		foundation({ box, plate, drum }, finish);
	} else if (name in links) {
		fiber({ part }, name);
	} else if (name === 'rabbitRim' || name === 'rabbitGuard') {
		conveyorRim(kit, name === 'rabbitGuard');
	} else if (name === 'rabbitLeft' || name === 'rabbitRight') {
		rollerGate(kit, name === 'rabbitRight', phase);
	} else if (name === 'rabbitPriority') {
		conveyorRim(kit, false);
		conveyorRim(kit, true);
		for (const [index, [x, z]] of queueSlots.entries()) {
			const urgent = index === 3 || index === 6;
			const frame = urgent ? phase : 0;
			rollerGate(kit, x === 42, frame, x, z, rimHeight);
			if (index >= 2) crate(x, z, rimHeight + gatePose(frame).height, urgent ? 'urgent' : 'waiting');
		}
		const first = scene.children.length;
		clockwork(kit, 'rabbitOut', phase);
		for (let i = first; i < scene.children.length; i++) scene.children[i].position.y += rabbitLift;
	} else if (name.startsWith('rabbit') || name.startsWith('crate')) {
		const first = scene.children.length;
		clockwork(
			kit,
			name.startsWith('crate') ? 'crateneutral' : study ? name.replace('rabbit', 'rabbitStudy') : name,
			phase,
		);
		// Keep depth and shadows intact. Only the neutral tape contributes light.
		if (name === 'crateMask')
			for (let i = first; i < scene.children.length; i++) {
				const mesh = scene.children[i];
				if (!mesh.userData.tape) mesh.material = matte;
			}
		// Tip a real crate mesh around its centre for the discharge sequence.
		if (name.startsWith('crate') && phase) tipCrate(first, phase);
		if (study) {
			if (phase) {
				const places = name.endsWith('In')
					? [
							[-37, 42, 8.8],
							[-17, 42, 8.8],
							[12, 42, 8.8],
							[42, 26, 8.8],
						]
					: [
							[42, -36, 18],
							[42, 13, 8.8],
							[27, 42, 8.8],
						];
				for (const [x, z, y] of places) {
					const start = scene.children.length;
					clockwork(kit, x === 27 ? 'crateurgent' : 'cratewaiting', 0);
					if (z === -36) tipCrate(start, phase);
					for (let i = start; i < scene.children.length; i++)
						scene.children[i].position.add(new T.Vector3(x, y, z));
				}
			}
		}
	} else if (name === 'client' || name === 'receive') shortCrane(tools, phase*0.7);
	else if (name === 'celery') celery(tools, phase);
	else if (name === 'nodeLoop') nodeLoop(tools, phase);
	else if (name === 'nodejs') {
		nodeRack(tools, tier);
		if (study) nodeLoop(tools, phase, tier);
	} else if (name === 'postgresql' || name === 'postgresRead')
		postgresVault(tools, name === 'postgresRead');
	else if (name === 'sqlite' || name === 'sqliteRead') {
		if (study) {
			nodeRack(tools, tier);
			nodeLoop(tools, phase * 2, tier);
		}
		const start = scene.children.length;
		sqlite(tools, phase, name === 'sqliteRead');
		if (study)
			for (let i = start; i < scene.children.length; i++)
				scene.children[i].position.add(new T.Vector3(sqliteMount.x, 0, sqliteMount.z));
	} else throw new Error('No model for ' + name);
	if(stepIndex!==undefined) assemble(scene,base,tools,name,stepIndex);
 if (study) wellPlane.constant -= pedestal;
	if (study) for (let i = base; i < scene.children.length; i++) scene.children[i].position.y += pedestal;
	renderer.render(scene, oversized ? craneCamera : camera);
	return renderer.domElement.toDataURL().split(',')[1];
}

// Render release cells with the same optical axis, foundry materials and lights as the study.
// Translate the frustum for added floors. A world unit projects to the same size at every tier.
export function releaseFrame(build, width, height, ox, oy, scale) {
	for (const obj of scene.children) obj.geometry?.dispose();
	scene.clear();
	scene.add(sky, sun, kick);
	wellPlane.constant = 0;
	const first = scene.children.length;
	const move = (from, dy) => {
		for (let i = from; i < scene.children.length; i++) scene.children[i].position.y += dy;
	};
	const vent = build(tools, () => scene.children.length, move, scene);
	if (scene.children.length === first) throw new Error('Empty foundry model');
	camera.setViewOffset(160, 160, 80 - ox, 110 - oy, width, height);
	if (renderer.domElement.width !== width * scale || renderer.domElement.height !== height * scale)
		renderer.setSize(width * scale, height * scale);
	renderer.render(scene, camera);
	return { vent, data: renderer.domElement.toDataURL().split(',')[1] };
}
