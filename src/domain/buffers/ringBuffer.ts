import { percentileSorted } from '../../utils/math';

/**
 * Fixed-capacity circular buffer over a Float64Array.
 * Writes never allocate; after capacity is reached the oldest sample is overwritten.
 */
export class NumericRingBuffer {
  readonly capacity: number;
  private readonly storage: Float64Array;
  private nextIndex = 0;
  private length = 0;
  private runningSum = 0;

  constructor(capacity: number) {
    if (!Number.isInteger(capacity) || capacity <= 0) {
      throw new RangeError('NumericRingBuffer capacity must be a positive integer');
    }
    this.capacity = capacity;
    this.storage = new Float64Array(capacity);
  }

  get size(): number {
    return this.length;
  }

  get isFull(): boolean {
    return this.length === this.capacity;
  }

  get utilization(): number {
    return this.length / this.capacity;
  }

  push(value: number): void {
    if (this.length === this.capacity) {
      this.runningSum -= this.storage[this.nextIndex] ?? 0;
    } else {
      this.length += 1;
    }
    this.storage[this.nextIndex] = value;
    this.runningSum += value;
    this.nextIndex = (this.nextIndex + 1) % this.capacity;
  }

  latest(): number | undefined {
    if (this.length === 0) return undefined;
    const index = (this.nextIndex - 1 + this.capacity) % this.capacity;
    return this.storage[index];
  }

  oldest(): number | undefined {
    if (this.length === 0) return undefined;
    const index = this.length === this.capacity ? this.nextIndex : 0;
    return this.storage[index];
  }

  /** Logical index 0 is the oldest retained sample. */
  at(logicalIndex: number): number | undefined {
    if (logicalIndex < 0 || logicalIndex >= this.length) return undefined;
    const start = this.length === this.capacity ? this.nextIndex : 0;
    return this.storage[(start + logicalIndex) % this.capacity];
  }

  toArray(): number[] {
    const result = new Array<number>(this.length);
    for (let i = 0; i < this.length; i += 1) {
      result[i] = this.at(i) ?? 0;
    }
    return result;
  }

  average(): number {
    return this.length === 0 ? 0 : this.runningSum / this.length;
  }

  min(): number {
    if (this.length === 0) return 0;
    let value = Number.POSITIVE_INFINITY;
    for (let i = 0; i < this.length; i += 1) {
      const sample = this.at(i) ?? 0;
      if (sample < value) value = sample;
    }
    return value;
  }

  max(): number {
    if (this.length === 0) return 0;
    let value = Number.NEGATIVE_INFINITY;
    for (let i = 0; i < this.length; i += 1) {
      const sample = this.at(i) ?? 0;
      if (sample > value) value = sample;
    }
    return value;
  }

  percentile(p: number): number {
    if (this.length === 0) return 0;
    const sorted = this.toArray().sort((a, b) => a - b);
    return percentileSorted(sorted, p);
  }

  reset(): void {
    this.storage.fill(0);
    this.nextIndex = 0;
    this.length = 0;
    this.runningSum = 0;
  }
}

export type QueueOfferResult = 'accepted' | 'replaced' | 'dropped';

/**
 * Bounded FIFO queue with an explicit overflow policy. Used for inbound external
 * events and the naive benchmark inbox where unbounded growth is unacceptable.
 */
export class BoundedQueue<T> {
  readonly capacity: number;
  readonly policy: 'drop-oldest' | 'drop-newest';
  private readonly items: T[] = [];

  constructor(capacity: number, policy: 'drop-oldest' | 'drop-newest' = 'drop-oldest') {
    if (!Number.isInteger(capacity) || capacity <= 0) {
      throw new RangeError('BoundedQueue capacity must be a positive integer');
    }
    this.capacity = capacity;
    this.policy = policy;
  }

  get size(): number {
    return this.items.length;
  }

  get utilization(): number {
    return this.items.length / this.capacity;
  }

  offer(item: T): QueueOfferResult {
    if (this.items.length < this.capacity) {
      this.items.push(item);
      return 'accepted';
    }
    if (this.policy === 'drop-newest') return 'dropped';
    this.items.shift();
    this.items.push(item);
    return 'replaced';
  }

  /** Removes and returns up to `max` items in FIFO order. */
  drain(max = this.capacity): T[] {
    if (this.items.length === 0) return [];
    return this.items.splice(0, Math.min(max, this.items.length));
  }

  peek(): readonly T[] {
    return this.items;
  }

  clear(): void {
    this.items.length = 0;
  }
}
