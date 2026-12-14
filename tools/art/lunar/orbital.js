// In-flight hardware. Dimensions and axes match the foundry's X, Z, elevation.
// Moving groups rotate around their bearings in 3D before the native raster bake.
import * as T from 'three';
import { finish } from './clockwork.js';
import { mechanism, tau, iron, dark, nickel, pewter, ivory, lamp } from './mechanics.js';

const enamel = 0xeee1c3, copper = 0xd78650, clay = 0xbb5644, blue = 0x436487, teal = 0x35888b;
const amber = lamp(0xffc47b), aqua = lamp(0x9df7ea), glass = lamp(0x378491);

function assembly(parent, x = 0, z = 0, y = 0) {
	const group = new T.Group();
	parent.add(group);
	group.position.set(x, y, z);
	function part(geometry, u, v, h, material) {
		const mesh = new T.Mesh(geometry, material);
		mesh.castShadow = mesh.receiveShadow = true;
		mesh.position.set(u, h, v);
		group.add(mesh);
		return mesh;
	}
	function box(u, v, h, w, d, height, m) {
		return part(new T.BoxGeometry(w, height, d), u, v, h + height / 2, m);
	}
	function drum(u, v, h, r, height, m) {
		return part(new T.CylinderGeometry(r, r, height, 48), u, v, h + height / 2, m);
	}
	function pipe(points, r, m) {
		const curve = new T.CatmullRomCurve3(points.map(([x, z, y]) => new T.Vector3(x, y, z)));
		part(new T.TubeGeometry(curve, 40, r, 8, false), 0, 0, 0, m);
	}
	return { group, ...mechanism({ part, box, drum, pipe }) };
}

// A swivelling dish, turned from a parabolic section with a rolled rim.
// The hoop and tripod move with the reflector, the yoke stays with the bus.
function dish(base, x, z, y, radius, tilt, scan, light) {
	base.post(x, z, y - 5, 3, 3, iron);
	base.post(x, z, y - 2.5, 3.6, 1.3, copper);
	const mount = assembly(base.group, x, z, y);
	mount.group.rotation.y = scan;
	mount.shaft(0, 0, 0, 2.4, 10, pewter, true);
	for (const s of [-1, 1]) {
		mount.block(s * 4, 0, -3.5, 1.4, 4, 4, nickel);
		mount.shaft(s * 5, 0, 0, 1.2, 1, iron, true);
	}
	const { group, part, ring, strut, post, drum } = assembly(mount.group);
	group.rotation.x = tilt;
	const depth = radius * 0.28;
	const section = [];
	for (let j = 0; j <= 24; j++) {
		const t = j / 24;
		section.push(new T.Vector2(t * radius, depth * t * t + 3));
	}
	part(new T.LatheGeometry(section, 80), 0, 0, -.65, finish(pewter));
	part(new T.LatheGeometry(section.reverse(), 80), 0, 0, 0, finish(enamel));
	post(0, 0, 0, 3.7, 3, nickel);
	ring(0, 0, 2.5 + depth, radius, .85, nickel);
	ring(0, 0, 3 + depth, radius - .45, .4, ivory);
	ring(0, 0, 3.2, 2.9, .9, dark);
	const focus = 3 + .91 * radius;
	for (let i = 0; i < 3; i++) {
		const a = i * tau / 3, u = Math.sin(a), v = Math.cos(a);
		strut([u * radius, v * radius, depth + 3], [u, v, focus], .6, iron);
	}
	post(0, 0, focus - 2.5, 2.1, 3.4, copper);
	drum(0, 0, focus + .9, 1.35, 1.5, light);
}

function boom(base, length, sign) {
	const steps = 6;
	const pitch = (length - 10) / steps;
	for (const y of [-2, 2]) base.strut([sign * 10, 0, y], [sign * length, 0, y], .85, nickel);
	for (let j = 0; j < steps; j++) {
		const x = (10 + j * pitch) * sign;
		base.strut([x, 0, -2], [x + pitch / 2 * sign, 0, 2], .7, pewter);
		base.strut([x + pitch / 2 * sign, 0, 2], [x + pitch * sign, 0, -2], .65, enamel);
	}
}

// Long range telemetry platform. A counterbalanced receiver tracks across the
// starboard side, opposite a truss-mounted field sensor and a finned power unit.
function voyager(scene, a) {
	const bus = assembly(scene, 0, 0, -5);
	bus.group.rotation.y = .22;
	const { block, shaft, post, strut, box, tube, hex, ring } = bus;
	hex(0, 0, -6, 13, 12, copper);
	for (const y of [-7, 5]) hex(0, 0, y, 13.4, 1.6, nickel);
	for (let i = 0; i < 6; i++) {
		const face = assembly(bus.group);
		face.group.rotation.y = (i + .5) * tau / 6;
		face.block(0, 11.35, -4.9, 9.5, .7, 8.6, i % 2 ? clay : iron);
		for (let j = 0; j < 4; j++)
			face.block(0, 11.86, -3.7 + 1.8 * j, 7, .9, .65, i % 2 ? copper : nickel);
	}
	boom(bus, 56, -1);
	block(-56, 0, -3.3, 7.5, 7.5, 6.6, copper);
	post(-56, 0, 3.3, 2.8, 1.4, ivory);
	ring(-56, 0, 4.7, 2.1, .55, pewter);
	for (const z of [-2, 2]) block(-56, z, -.35, 7.9, .72, 3.8, nickel);
	shaft(29, 0, 0, 1.8, 36, pewter, true);
	shaft(40, 0, 0, 5.5, 20, iron, true);
	for (let i = 0; i < 9; i++) shaft(31 + i * 2.4, 0, 0, 6.4, 1, nickel, true);
	shaft(50, 0, 0, 4, 2.4, copper, true);
	tube([[29, 0, 3], [23, 0, 3], [18, 0, 1.5], [10, 0, 2]], .7, copper);
	for (const sign of [-1, 1]) {
		strut([0, sign * 10, -2], [0, sign * 35, -2], .85, nickel);
		strut([0, sign * 35, -2], [0, sign * 46, -2], .65, enamel);
	}
	block(0, 27, -5, 9, 9, 7, nickel);
	for (const z of [24, 26, 28, 30]) block(0, z, 2, 6, .85, .4, pewter);
	shaft(0, 32, -2, 3, 4, dark);
	box(0, 34, -3.5, 3, .75, 3, aqua);
	post(0, 0, 6.6, 7, 2.8, iron);
	dish(bus, 0, 0, 13, 21.5, .33 + .29 * Math.sin(a), -.3 + .52 * Math.cos(a), amber);
}

// Split photovoltaic wings pivot around a slip ring. The gridded glass changes
// brightness with the solar tracking angle, including along the shadowed side.
function arrays(bus, sign, span, chord, tilt, split) {
	bus.shaft(sign * 13, 0, 0, 1.5, 12, nickel, true);
	bus.shaft(sign * 14, 0, 0, 3.1, 4, copper, true);
	const { block, group } = assembly(bus.group, sign * 17);
	group.rotation.x = tilt;
	const half = chord / 2;
	for (const side of [-1, 1]) {
		const z = side * (half / 2 + 1);
		block(sign * span / 2, z, -.8, span, half, 1.1, blue);
		for (let j = 0; j < 3; j++)
			block(sign * span / 2, z + (j - 1) * half / 4, .3, span, .48, .5, 0x293c5a);
		for (let i = 0; i < 7; i++)
			block(sign * i * span / 6, z, .32, i % 3 ? .55 : .95, half, .68, i % 3 ? 0x789fbb : nickel);
		for (const edge of [-1, 1]) block(sign * span / 2, z + edge * half / 2, 0, span, .9, 1.1, nickel);
	}
	block(sign * span / 2, 0, -1, span, 1.8, 2, split ? copper : pewter);
}

function survey(scene, a) {
	const bus = assembly(scene);
	bus.group.rotation.y = -.14;
	const { block, shaft, ring, strut, tube } = bus;
	for (const sign of [-1, 1]) arrays(bus, sign, 39, 18, -.27 + .28 * Math.sin(a), false);
	shaft(0, -4, 0, 11, 37, teal);
	for (const z of [-22, -17, -10, 10, 13]) {
		shaft(0, z, 0, 11.7, 1.5, z === -10 ? copper : nickel);
	}
	for (const sign of [-1, 1]) {
		block(sign * 6.8, -3, -9.5, 5, 17, 5, pewter);
		tube([[sign * 8, 6, 6], [sign * 8.8, 5, 8], [sign * 8.8, -8, 8], [sign * 6, -12, 7]], .65, enamel);
	}
	shaft(0, -25, 0, 7, 5, ivory);
	shaft(0, -29, 0, 4, 4, iron);
	block(0, 1, 10, 10, 10, 4.5, ivory);
	for (let j = -1; j <= 1; j++) block(0, 1 + j * 2, 14.4, 7, .84, .4, iron);
	// The scanning telescope has a cradle bearing and a recessed lens hood.
	for (const s of [-1, 1]) strut([s * 8, 11, 0], [s * 9.6, 20, 0], 2.1, enamel);
	const head = assembly(bus.group, 0, 20);
	head.group.rotation.x = -.16 + .36 * Math.cos(a);
	head.shaft(0, 0, 0, 2, 23, copper, true);
	head.shaft(0, 0, 0, 8.6, 12, enamel);
	head.ring(0, -2, 0, 8.7, .62, nickel, 'z');
	for (const sign of [-1, 1]) head.shaft(sign * 11, 0, 0, .9, 2.5, nickel, true);
	head.shaft(0, 6, 0, 9, 3, iron);
	head.ring(0, 7.5, 0, 6.8, 1, nickel, 'z');
	head.shaft(0, 7.6, 0, 6.2, .7, dark);
	head.drum(0, 8.12, -.15, 5.1, .3, glass).rotation.x = Math.PI / 2;
	head.box(-1.7, 8.36, 1, 2.4, .5, 1.6, aqua);
	ring(0, -20, 0, 11, .5, copper, 'z');
}

function relay(scene, a) {
	const bus = assembly(scene, 0, 0, -6);
	bus.group.rotation.y = .58;
	const { post, ring, block, strut, tube, drum } = bus;
	for (const sign of [-1, 1]) arrays(bus, sign, 29, 35, -.19 + .3 * Math.sin(a), true);
	post(0, 0, -10, 11, 20, enamel);
	post(0, 0, -4, 11.4, 8, clay);
	for (const y of [-11, -6, 4.2, 9.5]) ring(0, 0, y, 10.9, 1, nickel);
	post(0, 0, -16, 6.5, 5, iron);
	drum(0, 0, -17.5, 4.6, 1.5, aqua);
	block(0, 11, -4.5, 8, 2, 8, pewter);
	for (let j = 0; j < 3; j++) block(0, 12, -3.4 + 2.1 * j, 6, .9, .95, dark);
	tube([[5, 9, 7], [6, 10, 4], [6, 10, -6], [4, 9, -9]], .65, copper);
	for (const side of [-1, 1]) {
		strut([0, 0, 8], [0, side * 16, 11], 2, nickel);
		strut([0, side * 8, 3], [0, side * 16, 10], .95, copper);
		dish(bus, 0, side * 16, 15, 12.2, .4 + .22 * Math.sin(a), side * (1.2 + Math.cos(a) * .85), side > 0 ? amber : aqua);
	}
}

// Cargo tug. The two attitude jets give a short alternating correction as the
// shuttle banks, with a much smaller continuous plasma glow inside the bells.
function shuttle(scene, a) {
	const bus = assembly(scene);
	bus.group.rotation.y = .42;
	bus.group.rotation.x = .14 * Math.cos(a);
	const { block, shaft, strut, box, tube, ring } = bus;
	shaft(0, 0, 0, 12, 47, enamel, true);
	for (const x of [-22, -18, -14, 7, 10, 19]) shaft(x, 0, 0, 12.4, x === -18 ? 6 : 1.35, x === -18 ? clay : nickel, true);
	strut([23, 0, 0], [34, 0, 0], 12, ivory, 36, 6);
	strut([34, 0, 0], [38, 0, 0], 6, pewter, 36, 2.4);
	strut([24, 0, 1.5], [29.5, 0, 1.5], 11.6, 0x244453, 36, 8.5);
	for (const side of [-1, 1]) {
		strut([23.8, side * 4.2, 12.6], [30, side * 3.4, 9.5], .56, nickel);
		strut([23.8, side * 11, 5.7], [30, side * 8.8, 3.5], .56, nickel);
	}
	ring(14, 0, 10, 5.1, 1.45, iron);
	bus.post(14, 0, 10, 5.75, 2.3, clay);
	ring(14, 0, 12.3, 4.1, .55, nickel);
	block(14, 0, 12.4, 4.6, 1.5, .62, ivory);
	for (const x of [-11, 3]) ring(x, 0, 0, 12, .55, nickel, 'x');
	for (const u of [-10, 10]) for (const x of [-9, 1]) bus.post(x, u / 2, 10.4, .63, .9, pewter);
	for (const side of [-1, 1]) {
		const z = side * 21;
		block(-3, z, -2.5, 15, 22, 4, iron);
		block(-3, z, 1.5, 13, 21, 1.2, nickel);
		strut([3, side * 11, 0], [-14, side * 30, 0], 2.2, copper);
		strut([-16, side * 11, -1], [-4, side * 29, -1], 1.4, pewter);
		tube([[-15, side * 7, 8], [-7, side * 10, 9], [-3, side * 14, 4], [-3, side * 24, 3]], .7, copper);
		shaft(-8, z * 1.4, 0, 5, 25, clay, true);
		for (const x of [-19, -16, 2]) shaft(x, z * 1.4, 0, 5.5, 1.8, nickel, true);
		for (const x of [-10, -7, -4]) block(x, z * 1.4, 4.3, 1.2, 5, .8, iron);
		strut([4, z * 1.4, 0], [9, z * 1.4, 0], 5, enamel, 24, 2.9);
		strut([-20, z * 1.4, 0], [-25, z * 1.4, 0], 3, iron, 24, 5);
		const puff = Math.max(0, side * Math.sin(a)) ** 4;
		shaft(-26, z * 1.4, 0, 3.1, 2, nickel, true);
		const length = 2 + 11 * puff;
		bus.part(new T.CylinderGeometry(.6, 3, length, 24), -27 - length / 2, z * 1.4, 0, aqua).rotation.z = Math.PI / 2;
	}
	for (let i = -1; i <= 1; i++) {
		block(-4, 12, 3.6 * i - 1.5, 11, 1.6, 2, iron);
		box(-4, 13, 3.6 * i - 1, 9, .6, 1, glass);
	}
	shaft(-25, 0, 0, 8.2, 5, iron, true);
	strut([-26, 0, 0], [-34, 0, 0], 5.8, pewter, 32, 8);
}

const models = { voyager, survey, relay, shuttle };
const scene = new T.Scene();
const light = new T.DirectionalLight(0xfff5df, 2.65);
light.position.set(-50, 120, 90);
light.castShadow = true;
Object.assign(light.shadow.camera, { left: -72, right: 72, top: 72, bottom: -72, far: 400 });
light.shadow.mapSize.set(2048, 2048);
light.shadow.bias = -.0004;
const sky = new T.HemisphereLight(0xd5e6ff, 0x958270, 1.5);
const rim = new T.DirectionalLight(0xc9e5ff, 1.05);
rim.position.set(78, 62, -105);
const renderer = new T.WebGLRenderer({ alpha: true, preserveDrawingBuffer: true });
renderer.shadowMap.enabled = true;

export function render(name, pose, poses, width, height) {
	const camera = new T.OrthographicCamera(-width / 2, width / 2, height / 2, -height / 2, .1, 500);
	camera.position.set(100, Math.SQRT2 * 100 * Math.tan(Math.asin(14 / 24)), 100);
	camera.lookAt(0, 0, 0);
	if (renderer.domElement.width !== width * 8) renderer.setSize(width * 8, height * 8);
	scene.traverse(child => child.geometry?.dispose());
	scene.clear();
	scene.add(light, sky, rim);
	models[name](scene, tau * pose / poses);
	renderer.render(scene, camera);
	return renderer.domElement.toDataURL().split(',')[1];
}

// Reuse the camera, materials and lights of the orbital workshop. Each dish
// pose is rendered around the two real bearings of its saddle.
export function radioStudio() {
	const camera = new T.OrthographicCamera(-20,20,32,-8,0.1,500);
	camera.position.set(100,Math.SQRT2 * 100 * Math.tan(Math.asin(14/24)),100);
	camera.lookAt(0,0,0);
	renderer.shadowMap.enabled = false;
	renderer.setSize(160,160);
	scene.clear();
	scene.add(light,sky,rim);
	const base=assembly(scene);
	base.post(0,0,0,5,2,iron);
	base.ring(0,0,2,4,.75,copper);
	base.post(0,0,2,2,7,pewter);
	dish(base,0,0,11,9,0,0,aqua);
	const mount=base.group.children.at(-1);
	const bowl=mount.children.at(-1);
	return (yaw,tilt)=>{
		mount.rotation.y=yaw*Math.PI/180;
		bowl.rotation.x=tilt*Math.PI/180;
		renderer.render(scene,camera);
		return renderer.domElement.toDataURL().split(',')[1];
	};
}

export function radioTower(parent, stage) {
	const m=assembly(parent);
	m.post(0,0,0,8,3,iron);
	m.post(0,0,3,7,1,nickel);
	for(let i=0;i<3;i++) {
		const leg=(i,t)=>[Math.cos(i*tau/3)*(7-t),Math.sin(i*tau/3)*(7-t),3+t*7];
		for(let j=0;j<Math.min(4,stage);j++) {
			m.strut(leg(i,j),leg(i,j+1),1.05,j%2?clay:ivory);
			m.strut(leg(i,j),leg(i+1,j+1),.7,nickel);
			m.strut(leg(i,j),leg(i+1,j),.8,iron);
		}
		if(stage>4){
			const [x,z]=leg(i,3);
			m.post(x,z,24,1.2,11,pewter);
			m.post(x,z,28,1.5,6,ivory);
		}
	}
	if(stage>4) {
		m.post(0,0,30,2,10,iron);
		m.post(0,0,36,1.5,5,clay);
		m.ring(0,0,31,4,1,copper);
		m.post(0,0,41,2,3,amber);
	}
}
