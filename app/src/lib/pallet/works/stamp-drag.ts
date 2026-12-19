/** A gesture belongs to the stamp row where it starts. Touch normally
 * captures the initial button until release, even over another stamp. */
export function beginStampDrag(event: PointerEvent) {
	if (event.button !== 0 || !event.isPrimary) return;
	event.preventDefault();
	const button = event.currentTarget;
	if (button instanceof Element && button.hasPointerCapture(event.pointerId))
		button.releasePointerCapture(event.pointerId);
	return event.pointerId;
}

/** The stamp commits on pointerup. Remeasuring can collapse the brief
 * before the browser hit-tests its compatibility click. Cancel that tap
 * on the starting stamp so it cannot also throw a neighbouring switch. */
export function endStampTap(event: TouchEvent) {
	if (event.cancelable) event.preventDefault();
}
