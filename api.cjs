'use strict';

const http = require('node:http');
const crypto = require('node:crypto');
const dns = require('node:dns').promises;
const { execFile } = require('node:child_process');
const net = require('node:net');

const SHORT_UUID = /^[A-Za-z0-9_-]{8,128}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HOST_NODE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_PANEL_BODY = 2 * 1024 * 1024;

const nonPublicIPv4 = new net.BlockList();
for (const [subnet, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4], ['255.0.0.0', 8],
]) nonPublicIPv4.addSubnet(subnet, prefix, 'ipv4');

const globalIPv6 = new net.BlockList();
globalIPv6.addSubnet('2000::', 3, 'ipv6');
const nonPublicIPv6 = new net.BlockList();
for (const [subnet, prefix] of [
  ['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20],
]) nonPublicIPv6.addSubnet(subnet, prefix, 'ipv6');

function isPublicAddress(address) {
  const family = net.isIP(address);
  if (family === 4) return !nonPublicIPv4.check(address, 'ipv4');
  if (family === 6) return globalIPv6.check(address, 'ipv6') && !nonPublicIPv6.check(address, 'ipv6');
  return false;
}

async function publicPingAddress(value) {
  const target = probeSni(value);
  if (!target) return null;
  if (net.isIP(target)) return isPublicAddress(target) ? target : null;
  try {
    const addresses = await dns.lookup(target, { all: true, verbatim: true });
    if (!addresses.length || addresses.some(({ address }) => !isPublicAddress(address))) return null;
    return addresses[0].address;
  } catch {
    return null;
  }
}

class ApiFailure extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function fail(status, message) {
  throw new ApiFailure(status, message);
}

function parseFallbackIds(value) {
  if (typeof value !== 'string' || !value || value.length > 2500) fail(400, 'Invalid fallback request');
  const ids = value.split(',');
  if (ids.length > 32 || ids.some(id => !HOST_NODE_ID.test(id))) fail(400, 'Invalid fallback request');
  return new Set(ids);
}

function panelOrigin(value) {
  const url = new URL(value);
  if (url.username || url.password || url.search || url.hash || !['', '/'].includes(url.pathname)) {
    throw new Error('Invalid Remnawave panel URL');
  }
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(url.hostname))) {
    throw new Error('Remnawave panel URL must use HTTPS');
  }
  return url.origin;
}

function finiteBytes(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
}

function safeName(value) {
  if (typeof value !== 'string') return '';
  return value.trim().replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 160);
}

function countryFlag(value) {
  if (typeof value !== 'string' || !/^[a-z]{2}$/i.test(value)) return '';
  const code = value.toUpperCase();
  return String.fromCodePoint(...[...code].map(char => char.codePointAt(0) + 127397));
}

function probeUrl(sni, host) {
  const address = probeSni(sni);
  const port = Number(host.port);
  if (!address || !Number.isInteger(port) || port < 1 || port > 65535) return null;
  try {
    const hostname = net.isIP(address) === 6 ? `[${address}]` : address;
    const url = new URL(`https://${hostname}/`);
    url.port = String(port);
    const path = typeof host.path === 'string' && host.path.startsWith('/') && host.path.length <= 512 ? host.path : '/';
    url.pathname = path;
    return url.toString();
  } catch {
    return null;
  }
}

function probeSni(value) {
  const raw = safeName(value);
  if (!raw || raw.length > 253 || raw.includes('://') || /\s/.test(raw)) return null;
  try {
    const ipv6 = (raw.match(/:/g) || []).length > 1 && !raw.startsWith('[');
    const parsed = new URL(`https://${ipv6 ? `[${raw}]` : raw}`);
    if (parsed.username || parsed.password || parsed.port || parsed.pathname !== '/' || parsed.search || parsed.hash) return null;
    const address = parsed.hostname.replace(/^\[|\]$/g, '');
    if (net.isIP(address)) return address;
    if (address.length <= 253 && /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?\.?$/i.test(address) && !address.includes('..')) return address;
  } catch {
    return null;
  }
  return null;
}

function effectiveSni(host, inbound) {
  const stream = inbound?.rawInbound?.streamSettings;
  const tls = stream?.tlsSettings;
  const reality = stream?.realitySettings;
  const inherited = [
    tls?.serverName,
    ...(Array.isArray(tls?.serverNames) ? tls.serverNames : []),
    reality?.serverName,
    ...(Array.isArray(reality?.serverNames) ? reality.serverNames : []),
  ];
  return [host?.sni, ...inherited].find(value => typeof value === 'string' && value.trim())?.trim() || null;
}

function pingOnce(address) {
  return new Promise(resolve => {
    execFile('/bin/ping', ['-n', '-c', '1', '-W', '1', address], {
      encoding: 'utf8', timeout: 1500, maxBuffer: 4096,
    }, (_error, stdout = '') => {
      const match = stdout.match(/\btime[=<]([\d.]+)\s*ms\b/i);
      const value = match ? Number(match[1]) : NaN;
      resolve(Number.isFinite(value) && value >= 0 ? Math.max(1, Math.round(value)) : null);
    });
  });
}

function application(agent) {
  const match = String(agent || '').slice(0, 1024).match(/\b(happ|incy|hiddify|v2rayng|v2rayn|streisand|shadowrocket|nekobox|nekoray|clash-verge|clash-meta|sing-box|hysteria)\b(?:[ /v:]+(\d+(?:\.\d+){0,4}(?:[-+][a-z0-9.]+)?))?/i);
  if (!match) return null;
  const names = {
    happ: 'Happ', incy: 'INCY', hiddify: 'Hiddify', v2rayng: 'v2rayNG', v2rayn: 'v2rayN',
    streisand: 'Streisand', shadowrocket: 'Shadowrocket', nekobox: 'NekoBox', nekoray: 'NekoRay',
    'clash-verge': 'Clash Verge', 'clash-meta': 'Clash Meta', 'sing-box': 'sing-box', hysteria: 'Hysteria',
  };
  return names[match[1].toLowerCase()] + (match[2] ? ` ${match[2]}` : '');
}

function createHandler({ origin, token, fetcher = fetch }) {
  origin = panelOrigin(origin);
  if (!token || /[\r\n]/.test(token)) throw new Error('Missing Remnawave API token');

  const buckets = new Map();
  const locks = new Map();
  const profileCache = new Map();
  const pingCache = new Map();
  let pending = 0;

  function profileInbounds(uuid) {
    const now = Date.now();
    const cached = profileCache.get(uuid);
    if (cached && cached.until > now) return cached.promise;
    const entry = { until: now + 300_000, promise: null };
    entry.promise = panel(`/config-profiles/${encodeURIComponent(uuid)}`).then(data => {
      const inbounds = data?.response?.inbounds;
      return new Map(Array.isArray(inbounds)
        ? inbounds.filter(item => item && typeof item.uuid === 'string').map(item => [item.uuid, {
          type: String(item.type || '').toLowerCase(),
          rawInbound: item.rawInbound && typeof item.rawInbound === 'object' ? item.rawInbound : null,
        }])
        : []);
    }).catch(() => {
      entry.until = Date.now() + 10_000;
      return new Map();
    });
    profileCache.set(uuid, entry);
    return entry.promise;
  }

  function serverPing(address) {
    const now = Date.now();
    const cached = pingCache.get(address);
    if (cached && cached.until > now) return cached.promise;
    const entry = { until: now + 30_000, promise: null };
    entry.promise = pingOnce(address).then(value => {
      entry.until = Date.now() + (value === null ? 5_000 : 30_000);
      return value;
    });
    pingCache.set(address, entry);
    if (pingCache.size > 512) {
      for (const [target, value] of pingCache) if (value.until <= now) pingCache.delete(target);
    }
    return entry.promise;
  }

  async function panel(path, body) {
    const response = await fetcher(`${origin}/api${path}`, {
      method: body ? 'POST' : 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      redirect: 'error',
      signal: AbortSignal.timeout(7000),
    });
    if (!response.ok) {
      if (response.status === 404) fail(404, 'Subscription unavailable');
      fail(502, 'Remnawave did not authorize the request');
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of response.body) {
      size += chunk.length;
      if (size > MAX_PANEL_BODY) fail(502, 'Panel response too large');
      chunks.push(chunk);
    }
    try {
      return JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      fail(502, 'Invalid panel response');
    }
  }

  function limit(key, write) {
    const now = Date.now();
    for (const [id, bucket] of buckets) if (bucket.until <= now) buckets.delete(id);
    const digest = crypto.createHash('sha256').update(key).digest('hex');
    const id = `${digest}:${write ? 'w' : 'r'}`;
    const max = write ? 10 : 45;
    let bucket = buckets.get(id);
    if (!bucket) {
      if (buckets.size >= 4096) fail(429, 'Try again later');
      bucket = { count: 0, until: now + 60_000 };
      buckets.set(id, bucket);
    }
    if (++bucket.count > max) fail(429, 'Too many requests');
  }

  async function resolve(key) {
    const data = await panel(`/subscriptions/by-short-uuid/${encodeURIComponent(key)}/raw?withDisabledHosts=false`);
    const user = data?.response?.user;
    if (!user || user.shortUuid !== key || ['DISABLED', 'DELETED'].includes(user.status)) {
      fail(404, 'Subscription unavailable');
    }
    const id = user.id ?? user.uuid;
    if (!(Number.isSafeInteger(id) && id > 0) && !UUID.test(String(id))) {
      fail(502, 'Unable to validate subscription');
    }
    return { id, user, raw: data.response };
  }

  async function devices(id) {
    const data = await panel(`/hwid/devices/${encodeURIComponent(id)}`);
    const payload = data?.response;
    const rows = payload?.devices;
    if (!Array.isArray(rows) || !Number.isSafeInteger(payload.total) || payload.total !== rows.length ||
        new Set(rows.map(row => row.hwid)).size !== rows.length ||
        rows.some(row => typeof row.hwid !== 'string' || !row.hwid)) {
      fail(502, 'Unable to read the complete device list');
    }
    return rows.map(device => ({
      hwid: device.hwid,
      platform: device.platform,
      os_version: device.osVersion,
      device_model: device.deviceModel,
      created_at: device.createdAt,
      application: application(device.userAgent),
    }));
  }

  async function summaryForUser(user) {
    let plan = safeName(user.tag);
    if (!plan && user.externalSquadUuid) {
      const external = await panel(`/external-squads/${encodeURIComponent(user.externalSquadUuid)}`);
      plan = safeName(external?.response?.name);
    }
    if (!plan && Array.isArray(user.activeInternalSquads)) {
      plan = user.activeInternalSquads.map(squad => safeName(squad?.name)).filter(Boolean).join(', ');
    }
    return {
      username: safeName(user.username) || '—',
      status: ['ACTIVE', 'DISABLED', 'EXPIRED', 'LIMITED', 'DELETED'].includes(user.status) ? user.status : 'DISABLED',
      plan_name: plan || 'Subscription',
      expires_at: typeof user.expireAt === 'string' ? user.expireAt : null,
      primary: {
        limit_bytes: finiteBytes(user.trafficLimitBytes),
        used_bytes: finiteBytes(user.userTraffic?.usedTrafficBytes),
      },
      secondary: null,
      server_now: new Date().toISOString(),
    };
  }

  async function hosts(key, fallbackIds = null, resolved = null) {
    const { id } = resolved || await resolve(key);
    const [accessibleData, hostData, nodeData] = await Promise.all([
      panel(`/users/${encodeURIComponent(id)}/accessible-nodes`),
      panel('/hosts'),
      panel('/nodes'),
    ]);
    const activeNodes = accessibleData?.response?.activeNodes;
    const hostRows = hostData?.response;
    const nodeRows = nodeData?.response;
    if (!Array.isArray(activeNodes) || !Array.isArray(hostRows) || !Array.isArray(nodeRows)) {
      fail(502, 'Unable to read available servers');
    }
    const active = new Map(activeNodes.filter(node => node && typeof node.uuid === 'string').map(node => [node.uuid, node]));
    const nodes = new Map(nodeRows.filter(node => node && typeof node.uuid === 'string').map(node => [node.uuid, node]));
    const profileIds = [...new Set(hostRows.map(host => host?.inbound?.configProfileUuid).filter(uuid => typeof uuid === 'string'))];
    const profiles = new Map();
    let nextProfile = 0;
    await Promise.all(Array.from({ length: Math.min(4, profileIds.length) }, async () => {
      while (nextProfile < profileIds.length) {
        const uuid = profileIds[nextProfile++];
        profiles.set(uuid, await profileInbounds(uuid));
      }
    }));
    const candidates = [];
    for (const host of hostRows) {
      if (!host || host.isDisabled || host.isHidden || typeof host.uuid !== 'string' || !Array.isArray(host.nodes)) continue;
      const assigned = host.nodes.filter(uuid => active.has(uuid));
      for (const nodeId of assigned) {
        const activeNode = active.get(nodeId);
        const node = nodes.get(nodeId);
        if (!node || node.isDisabled) continue;
        const nodeName = safeName(activeNode.nodeName || node.name);
        let name = safeName(host.remark) || safeName(host.serverDescription) || nodeName || safeName(host.host) || 'Server';
        const flag = countryFlag(activeNode.countryCode || node.countryCode);
        if (flag && !/^[\u{1f1e6}-\u{1f1ff}]{2}/u.test(name)) name = `${flag} ${name}`;
        const inboundId = host.inbound?.configProfileInboundUuid;
        const inbound = profiles.get(host.inbound?.configProfileUuid)?.get(inboundId);
        const hysteria = inbound?.type.includes('hysteria') || false;
        const sni = effectiveSni(host, inbound);
        const id = `${host.uuid}:${nodeId}`;
        const useIcmp = hysteria || fallbackIds?.has(id) === true;
        candidates.push({
          id,
          name,
          probe_url: useIcmp ? null : probeUrl(sni, host),
          probe_target: useIcmp ? probeSni(sni) : null,
          state: node.isConnected === false ? 'unavailable' : 'online',
        });
      }
    }
    const selected = fallbackIds ? candidates.filter(candidate => fallbackIds.has(candidate.id)) : candidates;
    const targets = [...new Set(selected.map(candidate => candidate.probe_target).filter(Boolean))];
    const pings = new Map();
    let nextTarget = 0;
    await Promise.all(Array.from({ length: Math.min(4, targets.length) }, async () => {
      while (nextTarget < targets.length) {
        const target = targets[nextTarget++];
        const address = await publicPingAddress(target);
        pings.set(target, address ? await serverPing(address) : null);
      }
    }));
    const servers = selected.map(({ probe_target, ...server }) => ({
      ...server,
      ...(probe_target ? { latency_ms: pings.get(probe_target) } : {}),
      ...(probe_target ? { latency_source: 'bs_icmp' } : {}),
    }));
    return { servers };
  }

  async function portal(key) {
    const resolved = await resolve(key);
    const [summaryData, hostsData, deviceRows] = await Promise.all([
      summaryForUser(resolved.user),
      hosts(key, null, resolved),
      devices(resolved.id),
    ]);
    return {
      summary: summaryData,
      servers: hostsData.servers,
      devices: deviceRows,
      limit: Number.isSafeInteger(resolved.user.hwidDeviceLimit) ? resolved.user.hwidDeviceLimit : 0,
    };
  }

  async function serial(key, action) {
    const previous = locks.get(key) || Promise.resolve();
    let release;
    const current = new Promise(resolve => { release = resolve; });
    locks.set(key, current);
    try {
      await previous;
      return await action();
    } finally {
      release();
      if (locks.get(key) === current) locks.delete(key);
    }
  }

  async function unlink(key, req) {
    if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) fail(415, 'JSON required');
    if (Number(req.headers['content-length']) > 2048) fail(413, 'Request too large');
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 2048) fail(413, 'Request too large');
      chunks.push(chunk);
    }
    let body;
    try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch { fail(400, 'Invalid JSON'); }
    if (!body || Array.isArray(body) || Object.keys(body).join(',') !== 'hwid' || typeof body.hwid !== 'string' || body.hwid.length < 1 || body.hwid.length > 512) {
      fail(400, 'Invalid request');
    }
    return serial(key, async () => {
      const { id } = await resolve(key);
      const before = await devices(id);
      if (!before.some(device => device.hwid === body.hwid)) fail(404, 'Device not found');
      let postError;
      try {
        await panel('/hwid/devices/delete', { [typeof id === 'number' ? 'userId' : 'userUuid']: id, hwid: body.hwid });
      } catch (error) {
        postError = error;
      }
      // A lost POST response is resolved by reading the state; never repeat the delete.
      const remaining = await devices(id);
      if (remaining.some(device => device.hwid === body.hwid)) {
        if (postError) throw postError;
        fail(409, 'Device reconnected; disconnect its VPN and retry');
      }
      return { ok: true, devices: remaining };
    });
  }

  return async (req, res) => {
    const reply = (status, data) => {
      if (res.destroyed) return;
      res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(JSON.stringify(data));
    };
    let requestUrl;
    try { requestUrl = new URL(req.url, 'http://localhost'); } catch { reply(400, { detail: 'Invalid request' }); return; }
    const path = requestUrl.pathname;
    if (req.method === 'GET' && path === '/health') { reply(200, { ok: true }); return; }
    if (pending >= 12) { reply(503, { detail: 'Try again later' }); return; }
    pending++;
    try {
      const write = req.method === 'POST' && path === '/devices/delete';
      const portalRead = req.method === 'GET' && path === '/portal';
      const fallbackRead = req.method === 'GET' && path === '/hosts' && requestUrl.searchParams.has('icmp');
      const read = portalRead || fallbackRead;
      if (!write && !read) fail(404, 'Not found');
      if (portalRead && [...requestUrl.searchParams.keys()].length) fail(400, 'Invalid portal request');
      if (fallbackRead && [...requestUrl.searchParams.keys()].some(name => name !== 'icmp')) fail(400, 'Invalid fallback request');
      if (fallbackRead && requestUrl.searchParams.getAll('icmp').length !== 1) fail(400, 'Invalid fallback request');
      if (req.headers['sec-fetch-site'] === 'cross-site') fail(403, 'Open the subscription page');
      const auth = req.headers.authorization || '';
      const key = auth.startsWith('Bearer ') ? auth.slice(7) : '';
      if (!SHORT_UUID.test(key)) fail(401, 'Open a valid subscription link');
      limit(key, write);

      let result;
      if (portalRead) result = await portal(key);
      else if (fallbackRead) result = await hosts(key, parseFallbackIds(requestUrl.searchParams.get('icmp')));
      else result = await unlink(key, req);
      reply(200, result);
    } catch (error) {
      reply(error instanceof ApiFailure ? error.status : 502, {
        detail: error instanceof ApiFailure ? error.message : 'Unable to reach Remnawave; retry later',
      });
    } finally {
      pending--;
    }
  };
}

module.exports = { createHandler, panelOrigin, application, probeUrl };

if (require.main === module) {
  try {
    const handler = createHandler({ origin: process.env.REMNAWAVE_PANEL_URL, token: process.env.REMNAWAVE_API_TOKEN });
    const server = http.createServer({ requestTimeout: 8000, headersTimeout: 5000, keepAliveTimeout: 1000 }, handler);
    server.maxConnections = 32;
    server.setTimeout(25_000, socket => socket.destroy());
    server.listen(3011, '0.0.0.0');
    server.on('error', () => { console.error('Subscription API failed to start; check panel configuration'); process.exit(1); });
    process.on('SIGTERM', () => server.close(() => process.exit(0)));
  } catch {
    console.error('Subscription API configuration is invalid');
    process.exit(1);
  }
}
