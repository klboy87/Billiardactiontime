// Visitor location (country, US state / region) for the admin dashboard, looked up on our own server.
// Uses the free DB-IP "IP to City Lite" database (CC BY 4.0, https://db-ip.com), downloaded once a month
// into the data folder. Visitor IP addresses are never sent anywhere and never stored: only the
// country and state/region are kept, with the same daily visitor id the visit counts already use.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';

const META_MARKER = Buffer.from([0xab, 0xcd, 0xef, ...Buffer.from('MaxMind.com')]);
const PAGE = 4096;

// Minimal reader for the MaxMind DB format (the format DB-IP ships). Reads the file in 4 KB pages on demand,
// so the 125 MB database is not held in memory.
export class MMDB {
  constructor(file) {
    this.fd = fs.openSync(file, 'r');
    this.size = fs.fstatSync(this.fd).size;
    this.pages = new Map();
    // Metadata sits at the end of the file after a marker.
    const tailLen = Math.min(this.size, 128 * 1024), tail = Buffer.alloc(tailLen);
    fs.readSync(this.fd, tail, 0, tailLen, this.size - tailLen);
    const at = tail.lastIndexOf(META_MARKER);
    if (at < 0) throw new Error('not a MaxMind DB file');
    this.meta = this.decodeFrom(tail, at + META_MARKER.length).value;
    this.nodeCount = this.meta.node_count;
    this.recordSize = this.meta.record_size;
    this.nodeBytes = this.recordSize * 2 / 8;
    this.treeSize = this.nodeCount * this.nodeBytes;
    this.dataStart = this.treeSize + 16;
    this.ipv4Start = 0;
    if (this.meta.ip_version === 6) { let n = 0; for (let i = 0; i < 96 && n < this.nodeCount; i++) n = this.record(n, 0); this.ipv4Start = n; }
  }
  close() { try { fs.closeSync(this.fd); } catch {} }
  byte(off) {
    const p = Math.floor(off / PAGE);
    let buf = this.pages.get(p);
    if (!buf) {
      buf = Buffer.alloc(PAGE); fs.readSync(this.fd, buf, 0, PAGE, p * PAGE);
      if (this.pages.size > 2048) this.pages.delete(this.pages.keys().next().value);   // ~8 MB cache
      this.pages.set(p, buf);
    }
    return buf[off - p * PAGE];
  }
  bytes(off, len) { const b = Buffer.alloc(len); for (let i = 0; i < len; i++) b[i] = this.byte(off + i); return b; }
  record(node, bit) {
    const base = node * this.nodeBytes, rs = this.recordSize;
    if (rs === 24) { const o = base + bit * 3; return (this.byte(o) << 16) | (this.byte(o + 1) << 8) | this.byte(o + 2); }
    if (rs === 28) {
      const mid = this.byte(base + 3);
      if (bit === 0) return (((mid & 0xf0) << 20) | (this.byte(base) << 16) | (this.byte(base + 1) << 8) | this.byte(base + 2)) >>> 0;
      return (((mid & 0x0f) << 24) | (this.byte(base + 4) << 16) | (this.byte(base + 5) << 8) | this.byte(base + 6)) >>> 0;
    }
    if (rs === 32) { const o = base + bit * 4; return this.bytes(o, 4).readUInt32BE(0); }
    throw new Error('unsupported record size ' + rs);
  }
  // Returns the decoded record for an IP string, or null.
  lookup(ip) {
    const bits = ipBits(ip);
    if (!bits) return null;
    let node = bits.length === 32 ? this.ipv4Start : 0;
    for (let i = 0; i < bits.length && node < this.nodeCount; i++) node = this.record(node, bits[i]);
    if (node === this.nodeCount || node < this.nodeCount) return null;   // not found
    const off = node - this.nodeCount - 16 + this.dataStart;
    return this.decodeAt(off).value;
  }
  decodeAt(off) { return this.decode({ get: o => this.byte(o), slice: (o, l) => this.bytes(o, l) }, off, this.dataStart); }
  decodeFrom(buf, off) { return this.decode({ get: o => buf[o], slice: (o, l) => buf.subarray(o, o + l) }, off, null); }
  // Generic MaxMind DB data decoder. src.get(offset) -> byte; base = start of the data section (for pointers).
  decode(src, off, base) {
    const ctrl = src.get(off++);
    let type = ctrl >> 5;
    if (type === 1) {   // pointer
      const ss = (ctrl >> 3) & 3, v = ctrl & 7;
      let p;
      if (ss === 0) { p = (v << 8) | src.get(off); off += 1; }
      else if (ss === 1) { p = ((v << 16) | (src.get(off) << 8) | src.get(off + 1)) + 2048; off += 2; }
      else if (ss === 2) { p = ((v << 24) | (src.get(off) << 16) | (src.get(off + 1) << 8) | src.get(off + 2)) + 526336; off += 3; }
      else { p = ((src.get(off) << 24) | (src.get(off + 1) << 16) | (src.get(off + 2) << 8) | src.get(off + 3)) >>> 0; off += 4; }
      return { value: this.decode(src, (base ?? 0) + p, base).value, next: off };
    }
    if (type === 0) { type = 7 + src.get(off++); }
    let size = ctrl & 31;
    if (size === 29) size = 29 + src.get(off++);
    else if (size === 30) { size = 285 + ((src.get(off) << 8) | src.get(off + 1)); off += 2; }
    else if (size === 31) { size = 65821 + ((src.get(off) << 16) | (src.get(off + 1) << 8) | src.get(off + 2)); off += 3; }
    const uint = () => { let v = 0; for (let i = 0; i < size; i++) v = v * 256 + src.get(off + i); return v; };
    switch (type) {
      case 2: return { value: Buffer.from(src.slice(off, size)).toString('utf8'), next: off + size };
      case 3: return { value: Buffer.from(src.slice(off, 8)).readDoubleBE(0), next: off + 8 };
      case 4: return { value: Buffer.from(src.slice(off, size)), next: off + size };
      case 5: case 6: case 9: case 10: return { value: uint(), next: off + size };
      case 8: { let v = uint(); if (size === 4 && v >= 0x80000000) v -= 0x100000000; return { value: v, next: off + size }; }
      case 7: {
        const o = {};
        for (let i = 0; i < size; i++) { const k = this.decode(src, off, base); const v = this.decode(src, k.next, base); o[k.value] = v.value; off = v.next; }
        return { value: o, next: off };
      }
      case 11: {
        const a = [];
        for (let i = 0; i < size; i++) { const v = this.decode(src, off, base); a.push(v.value); off = v.next; }
        return { value: a, next: off };
      }
      case 14: return { value: size !== 0, next: off };
      case 15: return { value: Buffer.from(src.slice(off, 4)).readFloatBE(0), next: off + 4 };
      default: return { value: null, next: off + size };
    }
  }
}

// IP string -> array of bits (32 for IPv4, 128 for IPv6), or null.
export function ipBits(ip) {
  ip = String(ip || '').trim().replace(/^\[|\]$/g, '');
  const v4m = ip.match(/^(?:::ffff:)?(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/i);
  if (v4m) {
    const parts = v4m.slice(1).map(Number);
    if (parts.some(n => n > 255)) return null;
    const bits = [];
    for (const n of parts) for (let i = 7; i >= 0; i--) bits.push((n >> i) & 1);
    return bits;
  }
  if (!ip.includes(':')) return null;
  const [head, tail] = ip.split('::');
  const h = head ? head.split(':') : [], t = tail !== undefined && tail ? tail.split(':') : [];
  const groups = tail !== undefined ? [...h, ...Array(8 - h.length - t.length).fill('0'), ...t] : h;
  if (groups.length !== 8 || groups.some(g => !/^[0-9a-f]{1,4}$/i.test(g))) return null;
  const bits = [];
  for (const g of groups) { const n = parseInt(g, 16); for (let i = 15; i >= 0; i--) bits.push((n >> i) & 1); }
  return bits;
}

// Country code, country name and state/region for an IP. Private and unknown addresses give null.
export function locate(db, ip) {
  if (!db) return null;
  let r;
  try { r = db.lookup(ip); } catch { return null; }
  if (!r || !r.country) return null;
  const sub = Array.isArray(r.subdivisions) && r.subdivisions[0];
  return {
    country: r.country.iso_code || null,
    countryName: r.country.names?.en || r.country.iso_code || null,
    region: sub ? (sub.names?.en || sub.iso_code || null) : null
  };
}

// Networks that are cloud/hosting companies rather than homes or phones. Bots that pretend to be a normal
// browser come from these, and they show up as "Virginia" or "California" because that is where the data
// centers are. Matched against the network owner name from the DB-IP ASN Lite database.
const HOSTING = /amazon|aws|google llc|google cloud|microsoft|azure|oracle|digitalocean|linode|akamai|ovh|hetzner|alibaba|tencent|huawei|contabo|vultr|choopa|constant company|m247|datacamp|cdn77|leaseweb|egihosting|hostinger|hostroyale|ionos|1&1|godaddy|rackspace|softlayer|ibm|scaleway|online s\.a\.s|netcup|hostwinds|psychz|quadranet|colocrossing|cogent|zenlayer|gcore|g-core|servers\.com|serverion|webglobe|hosting|cloud|data ?center|datacenter|server|vps|colo|dedicated|facebook|meta platforms|censys|shodan|internet measurement|security|scanner/i;
// Real people behind a privacy relay (iCloud Private Relay, Cloudflare WARP) are not hosting.
const NOT_HOSTING = /cloudflare|apple inc|icloud/i;
export function isHostingOrg(org) { return !!org && HOSTING.test(org) && !NOT_HOSTING.test(org); }

// Keeps current copies of the two databases in dataDir/geo (downloads at most once a month; never blocks the site).
export function startGeo(dataDir, { log = () => {}, fetchFn = fetch } = {}) {
  const dir = path.join(dataDir, 'geo');
  const dbs = {
    city: { file: path.join(dir, 'dbip-city-lite.mmdb'), url: m => `https://download.db-ip.com/free/dbip-city-lite-${m}.mmdb.gz`, db: null },
    asn: { file: path.join(dir, 'dbip-asn-lite.mmdb'), url: m => `https://download.db-ip.com/free/dbip-asn-lite-${m}.mmdb.gz`, db: null }
  };
  let busy = false;
  const open = (k) => { const d = dbs[k]; try { const next = new MMDB(d.file); const old = d.db; d.db = next; if (old) old.close(); log(`geo: ${k} database ready`); } catch (e) { log(`geo: could not open ${k} database: ` + e.message); } };
  async function refreshOne(k) {
    const d = dbs[k];
    let age = Infinity;
    try { age = Date.now() - fs.statSync(d.file).mtimeMs; } catch {}
    if (!d.db && age < Infinity) open(k);
    if (age < 32 * 864e5) return;
    fs.mkdirSync(dir, { recursive: true });
    const months = [0, 1].map(back => { const t = new Date(); t.setUTCDate(1); t.setUTCMonth(t.getUTCMonth() - back); return t.toISOString().slice(0, 7); });
    for (const m of months) {
      const res = await fetchFn(d.url(m));
      if (!res.ok || !res.body) continue;
      const tmp = d.file + '.tmp';
      await pipeline(Readable.fromWeb(res.body), zlib.createGunzip(), fs.createWriteStream(tmp));
      new MMDB(tmp).close();                      // make sure it reads before swapping it in
      fs.renameSync(tmp, d.file);
      log(`geo: downloaded ${k} database ${m}`);
      open(k);
      break;
    }
  }
  async function refresh() {
    if (busy) return;
    busy = true;
    for (const k of Object.keys(dbs)) { try { await refreshOne(k); } catch (e) { log(`geo: ${k} download failed: ` + e.message); } }
    busy = false;
  }
  refresh();
  const t = setInterval(refresh, 24 * 3600 * 1000); t.unref?.();
  return {
    locate: ip => {
      const loc = locate(dbs.city.db, ip);
      if (!loc) return null;
      let org = null;
      try { org = dbs.asn.db?.lookup(ip)?.autonomous_system_organization || null; } catch {}
      return { ...loc, org, hosting: dbs.asn.db ? isHostingOrg(org) : null };
    },
    ready: () => !!dbs.city.db && !!dbs.asn.db
  };
}
