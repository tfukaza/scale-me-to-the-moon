import * as T from 'three';
import { iron, nickel } from './mechanics.js';
import { releaseFrame } from './models.js';
import { queueRegister, queueRegisterMount } from './queue-register.js';

const jamb = new T.Vector3(...queueRegisterMount);
const pitchAxis = new T.Vector3(1, 0, 0);
const pitch = -82 * Math.PI / 180;
const size = 0.44;

export function roofShutterFrame(inlet, side, step, scale) {
	const seat = new T.Vector3(13.2 * side, 23, 8);
	return releaseFrame((m, count, _move, scene) => {
		const first = count();
		// The foot stays off the half-tile rollers. A nickel shelf raises
		// the shared register to the top of the Intake's drive housing.
		const { x, y } = seat, spine = seat.z - 6;
		m.block(x, spine, 6.5, 6.4, 10.8, 1.8, iron);
		m.block(x, spine, 8.3, 3.4, 5.1, y - 5, iron);
		m.block(x, spine, y + 2.9, 6.6, 13.1, 0.8, nickel);
		const registers = count();
		queueRegister(m, step);
		for (let i = registers; i < count(); i++) {
			const object = scene.children[i];
			object.position.sub(jamb).multiplyScalar(size).applyAxisAngle(pitchAxis, pitch).add(seat);
			object.rotateOnWorldAxis(pitchAxis, pitch);
			object.scale.multiplyScalar(size);
		}
		// Aim the fixed bracket toward the actual outside edge of the Intake.
		const yaw = -(inlet + 1) * Math.PI / 2;
		for (let i = first; i < count(); i++) {
			const object = scene.children[i];
			object.position.applyAxisAngle(scene.up, yaw);
			object.rotateOnWorldAxis(scene.up, yaw);
		}
	}, 56, 64, 28, 42, scale).data;
}
