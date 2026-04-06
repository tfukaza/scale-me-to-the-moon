export class ConnectionPool {
	readonly targetNodeId: string;
	readonly maxSize: number;
	used: number = 0;

	constructor(targetNodeId: string, maxSize: number) {
		this.targetNodeId = targetNodeId;
		this.maxSize = maxSize;
	}

	tryAcquire(): boolean {
		if (this.used >= this.maxSize) return false;
		this.used++;
		return true;
	}

	release(): void {
		if (this.used > 0) this.used--;
	}

	get available(): number {
		return this.maxSize - this.used;
	}

	get isFull(): boolean {
		return this.used >= this.maxSize;
	}
}
