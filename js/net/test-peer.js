/**
 * Stands in for PeerJS in automated tests (window.TEST_PEER), so several tabs can play each other with no
 * internet. Set TEST_PEER.lag to delay messages by that many milliseconds. Not used in real games.
 */
class Conn {
  constructor(owner, peer, key) {
    Object.assign(this, { owner, peer, key, open: false, on_: {} });
  }
  on(name, fn) { (this.on_[name] ??= []).push(fn); }
  fire(name, v) { this.on_[name]?.forEach((fn) => fn(v)); }
  send(data) {
    const wire = JSON.parse(JSON.stringify(data)); // like the real thing: plain data only
    if (this.open) setTimeout(() => this.owner.post({ t: 'data', to: this.peer, key: this.key, data: wire }), window.TEST_PEER.lag || 0);
  }
  close() {
    if (!this.open) return;
    this.open = false;
    this.owner.post({ t: 'close', to: this.peer, key: this.key });
    setTimeout(() => this.fire('close'));
  }
}

export class TestPeer {
  constructor(id) {
    this.id = id || `p${Math.random().toString(36).slice(2, 9)}`;
    this.on_ = {};
    this.conns = {};
    this.bus = new BroadcastChannel('sab-test');
    this.bus.onmessage = ({ data }) => this.read(data);
    let taken = false;
    this.taken = () => (taken = true);
    this.claim = Date.now() + Math.random();
    if (id) this.post({ t: 'who', to: id, claim: this.claim });
    setTimeout(() => {
      if (this.destroyed) return;
      if (taken) { this.dead = true; this.fire('error', { type: 'unavailable-id' }); }
      else { this.ready = true; this.fire('open', this.id); }
    }, id ? 300 : 20);
  }
  on(name, fn) { (this.on_[name] ??= []).push(fn); }
  fire(name, v) { this.on_[name]?.forEach((fn) => fn(v)); }
  post(m) { if (!this.destroyed) this.bus.postMessage({ ...m, from: this.id }); }
  connect(to) {
    const c = new Conn(this, to, Math.random().toString(36).slice(2));
    this.conns[c.key] = c;
    this.post({ t: 'call', to, key: c.key });
    setTimeout(() => !c.open && !c.was && this.fire('error', { type: 'peer-unavailable' }), 400);
    return c;
  }
  read(m) {
    if (m.to !== this.id || this.destroyed) return;
    if (m.t === 'mine') return this.taken();
    if (m.t === 'who' && !this.dead && (this.ready || this.claim < m.claim)) return this.post({ t: 'mine', to: m.to });
    if (!this.ready) return;
    const c = this.conns[m.key];
    if (m.t === 'call') {
      const n = (this.conns[m.key] = new Conn(this, m.from, m.key));
      n.open = n.was = true;
      this.fire('connection', n);
      this.post({ t: 'answer', to: m.from, key: m.key });
    } else if (m.t === 'answer' && c) { c.open = c.was = true; c.fire('open'); }
    else if (m.t === 'data' && c?.open) c.fire('data', m.data);
    else if (m.t === 'close' && c?.open) { c.open = false; c.fire('close'); }
  }
  reconnect() {}
  destroy() {
    for (const c of Object.values(this.conns)) c.close();
    this.destroyed = true;
    setTimeout(() => this.bus.close(), 20);
  }
}
