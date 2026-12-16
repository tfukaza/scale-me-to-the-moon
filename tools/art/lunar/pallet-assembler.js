// Positions are projected art pixels. Both the tooling and its payload
// sample the same path over each measured stroke.
export function assemblyPaths({ flange, heights, tank, bell, nose }) {
	const steps = 30;
	const reach = 18;
	const open = 49;
	const poses = [];
	const byPose = new Map();
	function machine(left, right, rise, ram, signal) {
		const pose = { left, right, rise, ram, signal };
		const key = JSON.stringify(pose);
		if (!byPose.has(key)) byPose.set(key, poses.push(pose) - 1);
		return byPose.get(key);
	}
	const idle = machine(reach, 0, 0, open, 0);
	function stroke(motor, seated) {
		return Array.from({ length: steps }, (_, tick) => {
			const move = (a, b, from, to) =>
				Math.round(from + (to - from) * Math.min(1, Math.max(0, (tick - a) / (b - a))));
			// The lower carriage brings the bell (or a stored engine) to the
			// die. A just-pressed engine never leaves the central socket.
			const right = seated ? 0 : move(0, 10, reach, 0);
			const close = motor ? 12 : 15;
			const lift = motor ? 17 : heights[0] - nose;
			const left = tick <= close ? move(close - 6, close, reach, 0) : move(close, close + 5, 0, reach);
			const rise = tick <= close ? move(3, close - 3, 0, lift) : move(close + 2, close + 9, lift, 0);
			const gap = tick <= close ? left : 0;
			const joined = motor ? tick >= 19 : tick >= close;
			const frame = motor ? -1 : Math.min(5, Math.max(0, tick - close));
			let ram, upper, lower, sink = 0;
			if (motor) {
				// Lower both inputs into the die. Only exchange them for the
				// finished motor under the ram, then lift it into the same jaws.
				const contact = lift + tank;
				ram = tick <= close ? move(4, close, open, contact)
					: tick <= 19 ? move(close, 19, contact, 1)
					: tick <= 23 ? move(19, 23, 1, flange)
					: move(23, 29, flange, open);
				const plunge = Math.max(0, contact - ram);
				upper = rise - move(0, 4, tank, 0);
				if (tick > close) upper = lift - plunge;
				lower = move(0, 4, bell, 0) + plunge;
				if (joined) sink = Math.max(0, flange - ram);
			} else {
				// Match the enamel tip at every seating pose. Clear the finished
				// rocket through its well while the head returns to the crossbar.
				ram = tick < close ? move(7, close, open, heights[0])
					: frame < 5 ? heights[frame] : move(20, 28, heights[5], open);
				upper = rise - move(0, 4, nose, 0);
				lower = seated ? 0 : move(0, 4, flange, 0);
				sink = move(24, 30, 0, heights[5]);
			}
			const signal = tick === 0 || (motor && tick === steps - 1) ? 1 : joined ? 5 : 3;
			const pose = machine(left, right, rise, ram, signal);
			// A standalone motor exits here. Chained motors stay seated.
			const release = motor && tick > 24 ? move(24, 30, 0, flange) : sink;
			return { pose, gap, upper, lower, joined, frame, sink, release };
		});
	}
	const engine = stroke(true, false);
	const rocket = stroke(false, true);
	const stored = stroke(false, false);
	return { poses, idle, engine, rocket, stored };
}
