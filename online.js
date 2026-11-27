const OnlineDraft = (() => {
  const endpoint = 'wss://ow-bp-server.caijunyan123.workers.dev';
  const storageKey = 'ow-online-host-v2';
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const curve = { name: 'ECDSA', namedCurve: 'P-256' };
  const signature = { name: 'ECDSA', hash: 'SHA-256' };
  const hmac = { name: 'HMAC', hash: 'SHA-256' };
  const packetPrefix = 'OWBP1 ';
  const roomPattern = /^bp-[a-f0-9]{32}$/;

  const pack = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
  const unpack = value => Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), char => char.charCodeAt(0));
  const seatKey = secret => crypto.subtle.importKey('raw', unpack(secret), hmac, false, ['sign', 'verify']);
  const publicKey = key => crypto.subtle.importKey('raw', unpack(key), curve, false, ['verify']);

  function invitation() {
    const params = new URLSearchParams(location.hash.slice(1));
    if (!params.has('room')) return null;
    const seat = params.get('seat');
    const auth = params.get('auth');
    if (params.has('seat') !== params.has('auth') || seat !== null && !/^[01]-[0-5]$/.test(seat)) {
      return { room: null };
    }
    return { room: params.get('room'), key: params.get('key'), seat, auth, role: seat ? 'player' : 'viewer' };
  }

  function savedHost() {
    try { return JSON.parse(sessionStorage.getItem(storageKey)); } catch { return null; }
  }

  function rememberHost(value) {
    try {
      if (value) sessionStorage.setItem(storageKey, JSON.stringify(value));
      else sessionStorage.removeItem(storageKey);
    } catch {}
  }

  async function createHost(name) {
    const keys = await crypto.subtle.generateKey(curve, true, ['sign', 'verify']);
    return {
      role: 'host',
      room: 'bp-' + crypto.randomUUID().replaceAll('-', ''),
      name,
      secret: pack(crypto.getRandomValues(new Uint8Array(32))),
      key: pack(await crypto.subtle.exportKey('raw', keys.publicKey)),
      privateKey: await crypto.subtle.exportKey('jwk', keys.privateKey)
    };
  }

  async function inviteLink(details, seat) {
    const url = new URL(location.href);
    const params = new URLSearchParams({ room: details.room, key: details.key });
    if (seat) {
      const master = await seatKey(details.secret);
      const token = await crypto.subtle.sign(hmac, master, encoder.encode(details.room + ':' + seat));
      params.set('seat', seat);
      params.set('auth', pack(token));
    }
    url.hash = params.toString();
    return url.href;
  }

  async function connect(details, onConnection, onState, onCommand) {
    if (!roomPattern.test(details.room) || !details.key) throw Error('邀请链接无效，请向房主索取新链接。');
    const isHost = details.role === 'host';
    const verifier = await publicKey(details.key);
    const signer = isHost ? await crypto.subtle.importKey('jwk', details.privateKey, curve, false, ['sign']) : null;
    const master = isHost ? await seatKey(details.secret) : null;
    const member = details.auth ? await seatKey(details.auth) : null;
    const seatKeys = new Map();
    let ws;
    let stopped = false;
    let connectionTimer;
    let retryTimer;
    let syncTimer;
    let reconnectDelay = 1000;
    let ready = false;
    let sequence = 0;
    let version = Date.now() * 1000;
    let outgoing = Promise.resolve();
    let incoming = Promise.resolve();
    let last;
    let pending = false;
    let requestTimer;
    let lastStateAt = 0;

    const send = packet => {
      if (ws?.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'message', sender: 'OWBP', message: packetPrefix + JSON.stringify(packet) }));
      }
    };

    const signedBytes = (type, payload) => encoder.encode(details.room + '\n' + type + '\n' + payload);

    function publish(snapshot, changed = true) {
      if (!isHost || stopped) return;
      if (changed) version++;
      sequence = Math.max(Date.now() * 1000, sequence + 1);
      last = { ...snapshot, seq: sequence, version };
      if (ws?.readyState !== WebSocket.OPEN) return;
      const payload = pack(encoder.encode(JSON.stringify(last)));
      outgoing = outgoing.catch(() => {}).then(async () => {
        const sig = await crypto.subtle.sign(signature, signer, signedBytes('state', payload));
        send({ type: 'state', payload, sig: pack(sig) });
      });
    }

    async function command(action, data) {
      if (details.role !== 'player' || !ready || pending || ws?.readyState !== WebSocket.OPEN) return;
      pending = true;
      const payload = pack(encoder.encode(JSON.stringify({ action, data, version, seat: details.seat })));
      try {
        const sig = await crypto.subtle.sign(hmac, member, signedBytes('command', payload));
        send({ type: 'command', payload, sig: pack(sig) });
      } finally {
        clearTimeout(requestTimer);
        requestTimer = setTimeout(() => { pending = false; send({ type: 'sync' }); }, 2000);
      }
    }

    async function receive(message) {
      const outer = JSON.parse(message);
      if (outer.type !== 'message' || typeof outer.message !== 'string' || !outer.message.startsWith(packetPrefix)) return;
      const packet = JSON.parse(outer.message.slice(packetPrefix.length));
      if (isHost && packet.type === 'sync') {
        if (last) publish(last, false);
        return;
      }
      if (typeof packet.payload !== 'string' || packet.payload.length > 8000 || typeof packet.sig !== 'string' || packet.sig.length > 100) return;
      const data = signedBytes(packet.type, packet.payload);
      if (!isHost && packet.type === 'state' && await crypto.subtle.verify(signature, verifier, unpack(packet.sig), data)) {
        const snapshot = JSON.parse(decoder.decode(unpack(packet.payload)));
        if (snapshot.seq <= sequence) return;
        sequence = snapshot.seq;
        version = snapshot.version;
        clearTimeout(requestTimer);
        pending = false;
        lastStateAt = Date.now();
        ready = true;
        onState(snapshot);
        onConnection('ready');
      }
      if (isHost && packet.type === 'command') {
        const request = JSON.parse(decoder.decode(unpack(packet.payload)));
        const seat = request.seat;
        if (typeof seat !== 'string' || !/^[01]-[0-5]$/.test(seat) || seat === '0-0') return;
        if (!seatKeys.has(seat)) {
          const token = await crypto.subtle.sign(hmac, master, encoder.encode(details.room + ':' + seat));
          seatKeys.set(seat, await seatKey(pack(token)));
        }
        if (!await crypto.subtle.verify(hmac, seatKeys.get(seat), unpack(packet.sig), data)) return;
        if ((request.action === 'name' || request.version === version) && onCommand(request.action, request.data, seat)) return;
        if (last) publish(last, false);
      }
    }

    function open() {
      if (stopped) return;
      onConnection('connecting');
      const connecting = new WebSocket(endpoint + '/room/' + details.room);
      ws = connecting;
      connectionTimer = setTimeout(() => connecting.close(), 9500);
      connecting.addEventListener('open', () => {
        clearTimeout(connectionTimer);
        reconnectDelay = 1000;
        if (isHost) {
          ready = true;
          onConnection('ready');
          if (last) publish(last, false);
          syncTimer = setInterval(() => { if (last) publish(last, false); }, 20000);
        } else {
          onConnection('waiting');
          send({ type: 'sync' });
          syncTimer = setInterval(() => {
            if (ready && Date.now() - lastStateAt > 45000) {
              ready = false;
              onConnection('waiting');
            }
            if (!ready) send({ type: 'sync' });
          }, 5000);
        }
      });
      connecting.addEventListener('message', event => {
        incoming = incoming.then(() => {
          if (!stopped && ws === connecting && typeof event.data === 'string' && event.data.length < 10000) return receive(event.data);
        }).catch(() => {});
      });
      connecting.addEventListener('close', event => {
        if (stopped || ws !== connecting) return;
        clearTimeout(connectionTimer);
        clearTimeout(requestTimer);
        clearInterval(syncTimer);
        ready = false;
        pending = false;
        onConnection(event.code === 1008 || event.code === 1013 ? 'full' : 'disconnected');
        retryTimer = setTimeout(open, reconnectDelay);
        reconnectDelay = Math.min(8000, reconnectDelay * 2);
      });
    }

    const stop = () => {
      stopped = true;
      clearTimeout(connectionTimer);
      clearTimeout(retryTimer);
      clearTimeout(requestTimer);
      clearInterval(syncTimer);
      ws?.close();
    };

    return { open, stop, publish, command, ready: () => ready };
  }

  return { invitation, savedHost, rememberHost, createHost, inviteLink, connect };
})();
