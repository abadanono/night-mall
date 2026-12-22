// Two phones, one room. Messages go through a free public MQTT relay over WebSocket, so it works on any Wi-Fi or mobile data.
// shortcut: a public relay has no uptime promise, switch to an own server if it ever drops out often.
const RELAY = { H: 'wss://broker.hivemq.com:8884/mqtt', E: 'wss://broker.emqx.io:8084/mqtt' };
const enc = new TextEncoder(), dec = new TextDecoder(), str = s => { const b = enc.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
export const packet = (type, body) => { const len = []; let n = body.length; do { let b = n % 128; n = n >> 7; if (n) b |= 128; len.push(b); } while (n); const p = new Uint8Array(1 + len.length + body.length); p[0] = type; p.set(len, 1); p.set(body, 1 + len.length); return p; };
// cuts complete packets off the front of the buffer: [[type, body], ...], rest
export function unpack(buf) { const out = []; let i = 0; for (;;) { let n = 0, k = 1, m = 1, b; do { if (i + k >= buf.length || k > 4) return [out, buf.slice(i)]; b = buf[i + k++]; n += (b & 127) * m; m *= 128; } while (b & 128); if (i + k + n > buf.length) return [out, buf.slice(i)]; out.push([buf[i], buf.subarray(i + k, i + k + n)]); i += k + n; } }

export const cleanCode = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
export const validCode = s => /^[HE][2-9A-HJKMNP-Z]{4}$/.test(s);
export async function newCode() {                              // first letter says which relay answered
  const abc = '23456789ABCDEFGHJKMNPQRSTUVWXYZ', r = crypto.getRandomValues(new Uint8Array(4));
  for (const k in RELAY) if (await new Promise(ok => { const w = new WebSocket(RELAY[k], 'mqtt'), t = setTimeout(() => done(false), 5000), done = v => { clearTimeout(t); w.onopen = w.onerror = null; w.close(); ok(v); }; w.onopen = () => done(true); w.onerror = () => done(false); })) return k + [...r].map(v => abc[v % abc.length]).join('');
  return null;
}

export class Link {
  constructor(code, role, onmsg) {                             // role: 'h' host or 'g' guest
    this.url = RELAY[code[0]]; this.out = `nmall1/${code}/${role}`; this.in = `nmall1/${code}/${role === 'h' ? 'g' : 'h'}`; this.onmsg = onmsg; this.up = false; this.wait = 500; this.open();
    this.timer = setInterval(() => { if (!this.up) return; if (performance.now() - this.last > 13000) this.ws.close(); else this.raw(packet(0xC0, [])); }, 5000);
    this.vis = () => { if (!document.hidden && !this.up) { clearTimeout(this.again); this.open(); } }; document.addEventListener('visibilitychange', this.vis);
  }
  raw(p) { if (this.ws.readyState === 1) this.ws.send(p); }
  open() {
    if (this.dead) return; const w = this.ws = new WebSocket(this.url, 'mqtt'); w.binaryType = 'arraybuffer'; let buf = new Uint8Array(0); const guard = setTimeout(() => w.close(), 7000);
    w.onopen = () => w.send(packet(0x10, [...str('MQTT'), 4, 2, 0, 30, ...str('nm' + Math.random().toString(36).slice(2, 12))]));
    w.onmessage = e => { const d = new Uint8Array(e.data), j = new Uint8Array(buf.length + d.length); j.set(buf); j.set(d, buf.length); this.last = performance.now(); const [list, rest] = unpack(j); buf = rest;
      for (const [t, b] of list) { if (t >> 4 === 2) w.send(packet(0x82, [0, 1, ...str(this.in), 0])); else if (t >> 4 === 9) { clearTimeout(guard); this.up = true; this.wait = 500; }
        else if (t >> 4 === 3) { try { const m = JSON.parse(dec.decode(b.subarray(2 + (b[0] << 8 | b[1])))); if (m && typeof m === 'object') this.onmsg(m); } catch (err) { if (!(err instanceof SyntaxError)) throw err; } } } };
    w.onclose = () => { clearTimeout(guard); if (this.ws !== w) return; this.up = false; if (!this.dead) this.again = setTimeout(() => this.open(), this.wait = Math.min(4000, this.wait * 1.6)); };
  }
  send(o) { if (this.up && this.ws.bufferedAmount < 20000) this.raw(packet(0x30, [...str(this.out), ...enc.encode(JSON.stringify(o))])); }
  close() { this.dead = true; clearInterval(this.timer); clearTimeout(this.again); document.removeEventListener('visibilitychange', this.vis); this.ws.close(); }
}
