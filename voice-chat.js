/* ==========================================================================
   HIDAMES PREMIUM VOICE CHAT MODULE (WEBRTC MESH OVER PEERJS)
   Shared across Ludo & Snakes & Ladders Online Multiplayer Modes
   ========================================================================== */

class HidamesVoiceChat {
  constructor() {
    this.peer = null;
    this.myPeerId = null;
    this.myColor = null;
    this.players = [];
    this.localStream = null;
    this.micEnabled = false;
    this.isMuted = false;
    this.isDeafened = false;
    this.calls = {}; // remotePeerId -> MediaConnection
    this.audioEls = {}; // remotePeerId -> HTMLAudioElement
    this.analysers = {}; // color -> { analyser, data, source }
    this.audioCtx = null;
    this.meterRaf = null;
    this.uiReady = false;
  }

  ensureUI() {
    if (this.uiReady) return;
    this.uiReady = true;

    const bar = document.createElement('div');
    bar.id = 'hidamesVoiceBar';
    bar.className = 'hidames-voice-bar hidden';
    bar.innerHTML = `
      <button type="button" id="voiceMicBtn" class="voice-btn" title="Enable / Mute Microphone">
        <span id="voiceMicIcon">🎙️</span>
        <span id="voiceMicText">Join Voice</span>
      </button>
      <div class="voice-peers" id="voicePeersList"></div>
      <button type="button" id="voiceDeafBtn" class="voice-btn" title="Mute / Unmute Incoming Voice">
        <span id="voiceDeafIcon">🔊</span>
      </button>
    `;
    document.body.appendChild(bar);

    document.getElementById('voiceMicBtn').addEventListener('click', () => this.toggleMic());
    document.getElementById('voiceDeafBtn').addEventListener('click', () => this.toggleDeafen());
  }

  attachPeer(peer, myColor) {
    if (!peer) return;
    this.ensureUI();
    this.peer = peer;
    this.myPeerId = peer.id;
    this.myColor = myColor;

    document.getElementById('hidamesVoiceBar').classList.remove('hidden');
    this.updateButtonsUI();
    this.startSpeakingMeter();

    peer.on('call', (call) => {
      // Answer incoming voice call even if mic isn't enabled (listen-only support)
      if (this.localStream) {
        call.answer(this.localStream);
      } else {
        call.answer(this.createSilentStream());
      }
      this.bindCallEvents(call);
    });
  }

  setMyColor(color) {
    this.myColor = color;
    this.renderPeerChips();
  }

  createSilentStream() {
    try {
      const ctx = this.getAudioContext();
      const dest = ctx.createMediaStreamDestination();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      gain.gain.value = 0;
      osc.connect(gain);
      gain.connect(dest);
      osc.start();
      return dest.stream;
    } catch (e) {
      return undefined;
    }
  }

  getAudioContext() {
    if (!this.audioCtx) {
      this.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (this.audioCtx.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  async toggleMic() {
    if (!this.peer) return;

    if (!this.localStream) {
      try {
        this.localStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true
          }
        });
        this.micEnabled = true;
        this.isMuted = false;
        this.attachAnalyser(this.myColor || 'self', this.localStream);
        this.renegotiateCallsWithMic();
        if (typeof showToast === 'function') showToast('🎙️ Voice Talk Live!');
      } catch (err) {
        if (typeof showToast === 'function') showToast('🎙️ Mic blocked — Listening Mode');
        return;
      }
    } else {
      this.isMuted = !this.isMuted;
      this.localStream.getAudioTracks().forEach(t => {
        t.enabled = !this.isMuted;
      });
      if (typeof showToast === 'function') {
        showToast(this.isMuted ? '🔇 Mic Muted' : '🎙️ Mic Unmuted');
      }
    }

    this.updateButtonsUI();
  }

  toggleDeafen() {
    this.isDeafened = !this.isDeafened;
    Object.values(this.audioEls).forEach(audio => {
      audio.muted = this.isDeafened;
    });
    this.updateButtonsUI();
    if (typeof showToast === 'function') {
      showToast(this.isDeafened ? '🔇 Voice Audio Muted' : '🔊 Voice Audio On');
    }
  }

  renegotiateCallsWithMic() {
    if (!this.peer || !this.localStream) return;
    // Close existing silent calls and call each peer with live mic stream
    Object.keys(this.calls).forEach(pid => {
      try { this.calls[pid].close(); } catch (e) {}
      delete this.calls[pid];
    });
    this.players.forEach(p => {
      if (p.peerId && p.peerId !== this.myPeerId) {
        this.callPeer(p.peerId, p.color);
      }
    });
  }

  syncPeers(players) {
    this.ensureUI();
    this.players = Array.isArray(players) ? players : [];
    this.renderPeerChips();

    if (!this.peer || !this.myPeerId) return;

    const activeIds = new Set(this.players.map(p => p.peerId).filter(Boolean));
    Object.keys(this.calls).forEach(pid => {
      if (!activeIds.has(pid)) {
        try { this.calls[pid].close(); } catch (e) {}
        delete this.calls[pid];
        if (this.audioEls[pid]) {
          this.audioEls[pid].remove();
          delete this.audioEls[pid];
        }
      }
    });

    // If mic is already live, initiate call to any new peer
    if (this.localStream) {
      this.players.forEach(p => {
        if (p.peerId && p.peerId !== this.myPeerId && !this.calls[p.peerId]) {
          this.callPeer(p.peerId, p.color);
        }
      });
    }
  }

  callPeer(remotePeerId, remoteColor) {
    if (!this.peer || !this.localStream || !remotePeerId || remotePeerId === this.myPeerId) return;
    if (this.calls[remotePeerId]) return;

    const call = this.peer.call(remotePeerId, this.localStream, {
      metadata: { color: this.myColor }
    });
    if (call) {
      call._remoteColor = remoteColor;
      this.bindCallEvents(call);
    }
  }

  bindCallEvents(call) {
    const pid = call.peer;
    this.calls[pid] = call;

    call.on('stream', (remoteStream) => {
      let audio = this.audioEls[pid];
      if (!audio) {
        audio = document.createElement('audio');
        audio.autoplay = true;
        audio.playsInline = true;
        document.body.appendChild(audio);
        this.audioEls[pid] = audio;
      }
      audio.srcObject = remoteStream;
      audio.muted = this.isDeafened;
      audio.play().catch(() => {});

      const player = this.players.find(p => p.peerId === pid);
      const color = (player && player.color) || call._remoteColor || (call.metadata && call.metadata.color) || pid;
      this.attachAnalyser(color, remoteStream);
    });

    call.on('close', () => {
      delete this.calls[pid];
      if (this.audioEls[pid]) {
        this.audioEls[pid].remove();
        delete this.audioEls[pid];
      }
    });

    call.on('error', () => {
      delete this.calls[pid];
    });
  }

  attachAnalyser(key, stream) {
    try {
      const ctx = this.getAudioContext();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);
      this.analysers[key] = {
        analyser,
        data: new Uint8Array(analyser.frequencyBinCount),
        source
      };
    } catch (e) {}
  }

  startSpeakingMeter() {
    if (this.meterRaf) return;
    const tick = () => {
      Object.entries(this.analysers).forEach(([color, entry]) => {
        if (color === this.myColor && (this.isMuted || !this.localStream)) {
          this.setSpeakingUI(color, false);
          return;
        }
        entry.analyser.getByteFrequencyData(entry.data);
        let sum = 0;
        for (let i = 0; i < entry.data.length; i++) sum += entry.data[i];
        const avg = sum / entry.data.length;
        this.setSpeakingUI(color, avg > 14);
      });
      this.meterRaf = requestAnimationFrame(tick);
    };
    this.meterRaf = requestAnimationFrame(tick);
  }

  setSpeakingUI(color, isSpeaking) {
    const chip = document.getElementById(`voice-chip-${color}`);
    if (chip) chip.classList.toggle('speaking', isSpeaking);
    const pod = document.getElementById(`pod-${color}`);
    if (pod) pod.classList.toggle('voice-speaking', isSpeaking);
  }

  renderPeerChips() {
    const list = document.getElementById('voicePeersList');
    if (!list) return;
    list.innerHTML = this.players.map(p => `
      <div class="voice-peer-chip" id="voice-chip-${p.color}">
        <span class="voice-dot" style="background: var(--${p.color})"></span>
        <span>${p.color === this.myColor ? 'You' : p.name}</span>
        <span class="voice-eq"><span></span><span></span><span></span></span>
      </div>
    `).join('');
  }

  updateButtonsUI() {
    const micBtn = document.getElementById('voiceMicBtn');
    const micIcon = document.getElementById('voiceMicIcon');
    const micText = document.getElementById('voiceMicText');
    const deafBtn = document.getElementById('voiceDeafBtn');
    const deafIcon = document.getElementById('voiceDeafIcon');

    if (micBtn) {
      micBtn.classList.remove('mic-live', 'mic-muted');
      if (!this.localStream) {
        micIcon.textContent = '🎙️';
        micText.textContent = 'Join Voice';
      } else if (this.isMuted) {
        micBtn.classList.add('mic-muted');
        micIcon.textContent = '🔇';
        micText.textContent = 'Muted';
      } else {
        micBtn.classList.add('mic-live');
        micIcon.textContent = '🎙️';
        micText.textContent = 'Live';
      }
    }

    if (deafBtn) {
      deafBtn.classList.toggle('deaf-active', this.isDeafened);
      deafIcon.textContent = this.isDeafened ? '🔇' : '🔊';
    }
  }

  destroy() {
    if (this.meterRaf) {
      cancelAnimationFrame(this.meterRaf);
      this.meterRaf = null;
    }
    if (this.localStream) {
      this.localStream.getTracks().forEach(t => t.stop());
      this.localStream = null;
    }
    Object.values(this.calls).forEach(c => { try { c.close(); } catch (e) {} });
    Object.values(this.audioEls).forEach(a => a.remove());
    this.calls = {};
    this.audioEls = {};
    this.analysers = {};
    this.peer = null;
    this.micEnabled = false;
    this.isMuted = false;
    this.isDeafened = false;
    const bar = document.getElementById('hidamesVoiceBar');
    if (bar) bar.classList.add('hidden');
  }
}

window.hidamesVoice = new HidamesVoiceChat();
