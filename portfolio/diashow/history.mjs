export class EditHistory {
  constructor(initial, limit = 80) { this.items = [structuredClone(initial)]; this.position = 0; this.limit = limit; this.group = null; this.time = 0; }
  push(value, { group = null, now = Date.now() } = {}) {
    if (JSON.stringify(this.items[this.position]) === JSON.stringify(value)) return;
    const combine = group && group === this.group && now - this.time < 750 && this.position > 0 && this.position === this.items.length - 1;
    this.items.splice(this.position + 1);
    if (combine) this.items[this.position] = structuredClone(value); else this.items.push(structuredClone(value));
    while (this.items.length > 2 && (this.items.length > this.limit || JSON.stringify(this.items).length > 4 * 1024 * 1024)) this.items.shift();
    this.position = this.items.length - 1; this.group = group; this.time = now;
  }
  get canUndo() { return this.position > 0; }
  get canRedo() { return this.position < this.items.length - 1; }
  undo() { this.group = null; if (this.canUndo) this.position--; return structuredClone(this.items[this.position]); }
  redo() { this.group = null; if (this.canRedo) this.position++; return structuredClone(this.items[this.position]); }
}
