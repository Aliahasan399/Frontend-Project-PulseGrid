import { describe, expect, it } from 'vitest';
import { BoundedQueue, NumericRingBuffer } from '../../src/domain/buffers/ringBuffer';
import { percentile } from '../../src/utils/math';

describe('NumericRingBuffer', () => {
  it('rejects invalid capacity', () => {
    expect(() => new NumericRingBuffer(0)).toThrow(RangeError);
    expect(() => new NumericRingBuffer(2.5)).toThrow(RangeError);
  });

  it('retains samples in chronological order until full', () => {
    const buffer = new NumericRingBuffer(5);
    buffer.push(10);
    buffer.push(20);
    buffer.push(30);
    expect(buffer.size).toBe(3);
    expect(buffer.toArray()).toEqual([10, 20, 30]);
    expect(buffer.oldest()).toBe(10);
    expect(buffer.latest()).toBe(30);
    expect(buffer.average()).toBe(20);
    expect(buffer.min()).toBe(10);
    expect(buffer.max()).toBe(30);
    expect(buffer.isFull).toBe(false);
    expect(buffer.utilization).toBeCloseTo(0.6);
  });

  it('overwrites the oldest sample when full and keeps the average accurate', () => {
    const buffer = new NumericRingBuffer(4);
    for (const value of [2, 4, 6, 8, 10, 12]) buffer.push(value);
    expect(buffer.size).toBe(4);
    expect(buffer.isFull).toBe(true);
    expect(buffer.toArray()).toEqual([6, 8, 10, 12]);
    expect(buffer.oldest()).toBe(6);
    expect(buffer.latest()).toBe(12);
    expect(buffer.average()).toBe(9);
    expect(buffer.at(0)).toBe(6);
    expect(buffer.at(3)).toBe(12);
    expect(buffer.at(4)).toBeUndefined();
    expect(buffer.at(-1)).toBeUndefined();
  });

  it('computes R-7 percentiles without mutating stored samples', () => {
    const buffer = new NumericRingBuffer(10);
    for (const value of [100, 20, 50, 40, 10]) buffer.push(value);
    expect(buffer.percentile(50)).toBe(40);
    expect(buffer.percentile(95)).toBeCloseTo(90);
    expect(buffer.toArray()).toEqual([100, 20, 50, 40, 10]);
    expect(percentile([1, 2, 3, 4], 25)).toBe(1.75);
    expect(percentile([], 95)).toBe(0);
  });

  it('reset clears storage and accounting', () => {
    const buffer = new NumericRingBuffer(3);
    buffer.push(5);
    buffer.push(7);
    buffer.reset();
    expect(buffer.size).toBe(0);
    expect(buffer.latest()).toBeUndefined();
    expect(buffer.average()).toBe(0);
    expect(buffer.toArray()).toEqual([]);
  });
});

describe('BoundedQueue', () => {
  it('drops the oldest item when configured with drop-oldest', () => {
    const queue = new BoundedQueue<number>(3, 'drop-oldest');
    expect(queue.offer(1)).toBe('accepted');
    expect(queue.offer(2)).toBe('accepted');
    expect(queue.offer(3)).toBe('accepted');
    expect(queue.offer(4)).toBe('replaced');
    expect(queue.peek()).toEqual([2, 3, 4]);
    expect(queue.utilization).toBe(1);
    expect(queue.drain(2)).toEqual([2, 3]);
    expect(queue.peek()).toEqual([4]);
  });

  it('keeps existing items when configured with drop-newest', () => {
    const queue = new BoundedQueue<string>(2, 'drop-newest');
    queue.offer('a');
    queue.offer('b');
    expect(queue.offer('c')).toBe('dropped');
    expect(queue.peek()).toEqual(['a', 'b']);
    expect(queue.drain()).toEqual(['a', 'b']);
    expect(queue.size).toBe(0);
  });

  it('rejects invalid capacity', () => {
    expect(() => new BoundedQueue<number>(0)).toThrow(RangeError);
  });
});
