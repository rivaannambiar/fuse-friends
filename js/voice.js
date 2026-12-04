// Fuse Friends — voice chat: everyone talks to everyone, peer to peer, set up through the room.
import { Sound } from './audio.js';
const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
const rms = an => { if (!an) return 0; const b = new Uint8Array(an.fftSize); an.getByteTimeDomainData(b); let s = 0; for (const v of b) { const x = (v - 128) / 128; s += x * x; } return Math.sqrt(s / b.length); };

export class Voice {
  constructor(net) {
    this.net = net; this.peers = new Map(); this.track = null; this.stream = null; this.level = 0; this.asked = false; this.micError = false; this.wait = {};
    net.on('signal', m => this.onSignal(m));
  }
  async askMic() {
    if (this.asked) return; this.asked = true;
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      this.track = this.stream.getAudioTracks()[0]; this.track.enabled = false;
      for (const P of this.peers.values()) if (P.tr) P.tr.sender.replaceTrack(this.track).catch(() => {});
      const ctx = Sound.ctx || Sound.ensure(); if (ctx) { this.myAn = ctx.createAnalyser(); this.myAn.fftSize = 512; ctx.createMediaStreamSource(this.stream).connect(this.myAn); }
    } catch (e) { this.micError = true; }
  }
  peer(pid) {
    const pc = new RTCPeerConnection({ iceServers: ICE }), P = { pc, pid, gain: null, an: null, level: 0, queue: [], tr: null };
    pc.onicecandidate = e => { if (e.candidate) this.net.signal(pid, { type: 'ice', c: e.candidate.toJSON() }); };
    pc.ontrack = e => this.listen(P, e.streams[0] || new MediaStream([e.track]));
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') this.close(pid); };
    this.peers.set(pid, P); return P;
  }
  listen(P, stream) {
    const a = new Audio(); a.srcObject = stream; a.muted = true; a.play().catch(() => {}); P.el = a; // Chrome only plays far-away voices through Web Audio if an element holds them too
    const ctx = Sound.ctx || Sound.ensure(); if (!ctx) { a.muted = false; return; }
    const src = ctx.createMediaStreamSource(stream); P.an = ctx.createAnalyser(); P.an.fftSize = 512; P.gain = ctx.createGain();
    src.connect(P.an); src.connect(P.gain); P.gain.connect(Sound.voiceOut);
  }
  async call(pid) {
    const P = this.peer(pid); P.tr = P.pc.addTransceiver('audio', { direction: 'sendrecv' });
    if (this.track) P.tr.sender.replaceTrack(this.track);
    const off = await P.pc.createOffer(); await P.pc.setLocalDescription(off);
    this.net.signal(pid, { type: 'offer', sdp: off.sdp });
  }
  async onSignal(m) {
    if (!m || !m.from) return;
    let P = this.peers.get(m.from);
    try {
      if (m.type === 'offer') {
        if (P) this.close(m.from);
        P = this.peer(m.from); await P.pc.setRemoteDescription({ type: 'offer', sdp: m.sdp });
        P.tr = P.pc.getTransceivers()[0]; if (P.tr) { P.tr.direction = 'sendrecv'; if (this.track) await P.tr.sender.replaceTrack(this.track); }
        const ans = await P.pc.createAnswer(); await P.pc.setLocalDescription(ans);
        this.net.signal(m.from, { type: 'answer', sdp: ans.sdp });
        for (const c of P.queue) await P.pc.addIceCandidate(c).catch(() => {}); P.queue = [];
      } else if (m.type === 'answer' && P) { await P.pc.setRemoteDescription({ type: 'answer', sdp: m.sdp }); for (const c of P.queue) await P.pc.addIceCandidate(c).catch(() => {}); P.queue = []; }
      else if (m.type === 'ice' && P) { if (P.pc.remoteDescription) await P.pc.addIceCandidate(m.c).catch(() => {}); else P.queue.push(m.c); }
    } catch (e) { console.warn('voice', e); }
  }
  close(pid) { const P = this.peers.get(pid); if (!P) return; try { P.pc.close(); } catch (e) { /* */ } if (P.el) P.el.srcObject = null; if (P.gain) try { P.gain.disconnect(); } catch (e) { /* */ } this.peers.delete(pid); }
  /** every frame: connect to new players, switch my mic on only when allowed, measure who's talking */
  tick(talking) {
    const n = this.net; if (!n.code || n.offline) return;
    const ids = new Set(n.players().filter(p => !p.me).map(p => p.id)), t = Date.now();
    for (const pid of ids) if (!this.peers.has(pid) && n.id < pid && !(this.wait[pid] > t)) { this.wait[pid] = t + 5000; this.call(pid).catch(e => console.warn(e)); }
    for (const pid of [...this.peers.keys()]) if (!ids.has(pid)) this.close(pid);
    if (this.track && this.track.enabled !== talking) this.track.enabled = talking;
    this.level = talking ? rms(this.myAn) : 0;
    for (const P of this.peers.values()) P.level = rms(P.an);
  }
  levelOf(pid) { const P = this.peers.get(pid); return P ? P.level : 0; }
  shutdown() { for (const pid of [...this.peers.keys()]) this.close(pid); if (this.stream) this.stream.getTracks().forEach(t => t.stop()); }
}
