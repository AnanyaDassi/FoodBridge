import { describe, expect, it } from "vitest";
import { PriorityQueue } from "./priorityQueue.js";

describe("PriorityQueue", () => {
  it("returns undefined when empty", () => {
    const q = new PriorityQueue<string>();
    expect(q.dequeue()).toBeUndefined();
    expect(q.peek()).toBeUndefined();
  });

  it("dequeues in ascending priority order", () => {
    const q = new PriorityQueue<string>();
    q.enqueue("c", 3);
    q.enqueue("a", 1);
    q.enqueue("d", 4);
    q.enqueue("b", 2);
    expect(q.size).toBe(4);
    expect([q.dequeue(), q.dequeue(), q.dequeue(), q.dequeue()]).toEqual(["a", "b", "c", "d"]);
    expect(q.size).toBe(0);
  });

  it("matches a sort on random input", () => {
    const values = Array.from({ length: 200 }, () => Math.floor(Math.random() * 1000));
    const q = new PriorityQueue<number>();
    values.forEach((v) => q.enqueue(v, v));
    const out: number[] = [];
    while (q.size) out.push(q.dequeue()!);
    expect(out).toEqual([...values].sort((a, b) => a - b));
  });
});
