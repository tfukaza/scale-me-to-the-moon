/** Millisecond bins through one second, then 10 ms bins through one minute. */
export type TimingHistogram = Record<number, number>;

export function recordTiming(histogram: TimingHistogram, milliseconds: number) {
	if (!Number.isFinite(milliseconds)) return;
	const whole = Math.max(0, Math.round(milliseconds));
	const bucket = whole > 60_000 ? 60_001 : whole > 1000 ? Math.ceil(whole / 10) * 10 : whole;
	histogram[bucket] = (histogram[bucket] ?? 0) + 1;
}
