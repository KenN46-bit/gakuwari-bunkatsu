// Worker を並べて大量の区間の運賃をまとめて計算する。
export class FarePool {
  constructor(size = Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 4) - 1))) {
    this.cache = new Map(); this.jobs = new Map(); this.seq = 0; this.queue = [];
    this.idle = Array.from({ length: size }, () => {
      const w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
      w.onmessage = ({ data }) => this.done(w, data);
      w.onerror = e => { this.fatal = new Error('計算エンジンを読み込めませんでした: ' + (e.message || '')); for (const j of this.jobs.values()) j.reject(this.fatal); this.jobs.clear(); };
      return w;
    });
  }
  done(w, { id, result, error }) {
    this.idle.push(w); const j = this.jobs.get(id); this.jobs.delete(id);
    if (j) error ? j.reject(new Error(error)) : j.resolve(result);
    this.pump();
  }
  pump() { while (this.idle.length && this.queue.length) this.idle.pop().postMessage(this.queue.shift()); }
  send(scripts, detail) {
    if (this.fatal) return Promise.reject(this.fatal);
    return new Promise((resolve, reject) => { const id = ++this.seq; this.jobs.set(id, { resolve, reject }); this.queue.push({ id, scripts, detail }); this.pump(); });
  }
  cancel() { for (const q of this.queue) { this.jobs.get(q.id)?.reject(new DOMException('cancel', 'AbortError')); this.jobs.delete(q.id); } this.queue = []; }
  detail(scripts) { return this.send(scripts, true); }
  async fares(scripts, onProgress = () => {}) {
    const need = scripts.filter(s => !this.cache.has(s)), size = 60; let n = 0; const all = [];
    for (let i = 0; i < need.length; i += size) {
      const part = need.slice(i, i + size);
      all.push(this.send(part).then(r => { r.forEach((x, k) => this.cache.set(part[k], x)); onProgress((n += part.length) / need.length); }));
    }
    await Promise.all(all);
    return scripts.map(s => this.cache.get(s));
  }
}
