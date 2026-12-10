interface ReplyPort<Request, Wire, Context> {
	send(request: Request, wire: Wire, at: number): number | null;
	receive(request: Request, wire: Wire, at: number): boolean;
	schedule(request: Request, index: number, due: number, context: Context): void;
	/** A service may consume an intermediate reply and start another request, e.g. on a cache miss. */
	consumed?(request: Request, wire: Wire, at: number, context: Context): boolean;
	finish(request: Request, at: number, delivered: boolean): void;
}

/** Walk the installed forward path backwards. Reserve one return leg at a time and check it
 * again on arrival so an outage or cable replacement can interrupt an in-flight reply. */
export class ReturnDelivery<Request, Wire, Context> {
	constructor(private readonly port: ReplyPort<Request, Wire, Context>) {}
	send(request: Request, path: readonly Wire[], index: number, at: number, context: Context) {
		if (index < 0) return this.port.finish(request, at, true);
		const wire = path[index];
		if (!wire) return this.port.finish(request, at, false);
		const due = this.port.send(request, wire, at);
		if (due === null) return this.port.finish(request, at, false);
		this.port.schedule(request, index, due, context);
	}
	arrive(request: Request, path: readonly Wire[], index: number, at: number, context: Context) {
		if (index >= 0) {
			const wire = path[index];
			if (!wire || !this.port.receive(request, wire, at)) return this.port.finish(request, at, false);
			if (this.port.consumed?.(request, wire, at, context)) return;
		}
		this.send(request, path, index - 1, at, context);
	}
}
