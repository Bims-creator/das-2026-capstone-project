// One position in the line: the value it holds, and a pointer to whoever is behind it.
class Node {
  constructor(value) {
    this.value = value;
    this.next = null;
  }
}

// First in, first out. Join at the back (tail), leave from the front (head).
export class Queue {
  constructor() {
    this.head = null;
    this.tail = null;
    this.length = 0;
  }

  // Join the back of the line. O(1): no loop, however long the line is.
  enqueue(value) {
    const node = new Node(value);
    if (this.tail) {
      this.tail.next = node;
    } else {
      this.head = node;
    }
    this.tail = node;
    this.length++;
  }

  // Leave from the front. O(1): just move the head pointer, nobody else shifts.
  dequeue() {
    if (!this.head) return undefined;
    const value = this.head.value;
    this.head = this.head.next;
    if (!this.head) this.tail = null;
    this.length--;
    return value;
  }

  // Look at who is first without removing them.
  peek() {
    return this.head ? this.head.value : undefined;
  }

  isEmpty() {
    return this.length === 0;
  }

  // Walk the list front to back. O(n), used only for printing in the demo.
  toArray() {
    const items = [];
    let current = this.head;
    while (current) {
      items.push(current.value);
      current = current.next;
    }
    return items;
  }
}