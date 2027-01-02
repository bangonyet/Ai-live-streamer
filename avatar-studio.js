const AvatarStudio = (() => {
  const LS_PREFIX = 'AVATAR_STUDIO_CACHE_V1_';
  const LS_ORIG_FACE = 'AVATAR_ORIG_FACE_V1';
  const LS_AVATAR_POSITION = 'STUDIO_HOLOGRAM_POSITION_V1';
  const DB_NAME = 'AVATAR_STUDIO_IDB_V1';
  const STORE_NAME = 'avatars';

  const state = {
    frameEl: null, imgEl: null, faceSrc: '', aiMap: {},
    mirror: false, scale: 1, posX: 0, posY: 0,
    ratio: '9:16', niche: 'EDUKASI',
    style: 'Mentor Edukasi', speaking: false, micSpeaking: false,
    hostGender: 'male', micStream: null, micSource: null,
    audioContext: null, analyser: null, micAnalyser: null,
    micWave: null, nativeAudioLevel: 0, nativeMicLevel: 0, visualizerFrame: 0,
    reactionTimer: 0, avatarPosition: null
  };

  const getKey = (n) => 'studio_' + (n || state.niche || 'EDUKASI');

  function applyAvatarPosition() {
    const frame = state.frameEl || document.getElementById('studioFrame');
    const avatar = document.getElementById('studioHostAvatar');
    if (!frame || !avatar || !state.avatarPosition) return;
    const maxX = Math.max(0, frame.clientWidth - avatar.offsetWidth);
    const maxY = Math.max(0, frame.clientHeight - avatar.offsetHeight);
    avatar.style.left = Math.round(maxX * state.avatarPosition.x) + 'px';
    avatar.style.top = Math.round(maxY * state.avatarPosition.y) + 'px';
    avatar.style.right = 'auto';
    avatar.style.bottom = 'auto';
  }

  function saveAvatarPosition() {
    try { localStorage.setItem(LS_AVATAR_POSITION, JSON.stringify(state.avatarPosition)); }
    catch (error) { console.error('Gagal menyimpan posisi hologram:', error); }
  }

  function initAvatarDrag() {
    const frame = state.frameEl || document.getElementById('studioFrame');
    const avatar = document.getElementById('studioHostAvatar');
    if (!frame || !avatar || avatar.dataset.dragReady) return;
    avatar.dataset.dragReady = '1';

    try {
      const saved = JSON.parse(localStorage.getItem(LS_AVATAR_POSITION) || 'null');
      if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
        state.avatarPosition = {
          x: Math.max(0, Math.min(1, saved.x)),
          y: Math.max(0, Math.min(1, saved.y))
        };
        applyAvatarPosition();
      }
    } catch (error) {
      console.error('Posisi hologram tersimpan tidak valid:', error);
    }

    let drag = null;
    avatar.addEventListener('pointerdown', (event) => {
      if (event.button !== undefined && event.button !== 0) return;
      const frameRect = frame.getBoundingClientRect();
      const avatarRect = avatar.getBoundingClientRect();
      drag = {
        pointerId: event.pointerId,
        offsetX: event.clientX - avatarRect.left,
        offsetY: event.clientY - avatarRect.top,
        frameRect
      };
      avatar.setPointerCapture(event.pointerId);
      event.preventDefault();
    });
    avatar.addEventListener('pointermove', (event) => {
      if (!drag || event.pointerId !== drag.pointerId) return;
      const maxX = Math.max(0, drag.frameRect.width - avatar.offsetWidth);
      const maxY = Math.max(0, drag.frameRect.height - avatar.offsetHeight);
      const left = Math.max(0, Math.min(maxX, event.clientX - drag.frameRect.left - drag.offsetX));
      const top = Math.max(0, Math.min(maxY, event.clientY - drag.frameRect.top - drag.offsetY));
      state.avatarPosition = {
        x: maxX ? left / maxX : 0,
        y: maxY ? top / maxY : 0
      };
      applyAvatarPosition();
    });
    const finishDrag = (event) => {
      if (!drag || event.pointerId !== drag.pointerId) return;
      drag = null;
      saveAvatarPosition();
    };
    avatar.addEventListener('pointerup', finishDrag);
    avatar.addEventListener('pointercancel', finishDrag);
    avatar.addEventListener('keydown', (event) => {
      if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      event.preventDefault();
      const rect = avatar.getBoundingClientRect();
      const frameRect = frame.getBoundingClientRect();
      const maxX = Math.max(0, frameRect.width - avatar.offsetWidth);
      const maxY = Math.max(0, frameRect.height - avatar.offsetHeight);
      const step = event.shiftKey ? 20 : 6;
      const left = Math.max(0, Math.min(maxX, rect.left - frameRect.left +
        (event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0)));
      const top = Math.max(0, Math.min(maxY, rect.top - frameRect.top +
        (event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0)));
      state.avatarPosition = { x: maxX ? left / maxX : 0, y: maxY ? top / maxY : 0 };
      applyAvatarPosition();
      saveAvatarPosition();
    });
    window.addEventListener('resize', applyAvatarPosition);
  }

  function openDb() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) return reject(new Error('No IDB'));
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
      };
      req.onsuccess = (e) => resolve(e.target.result);
      req.onerror = () => reject(req.error || new Error('IDB error'));
    });
  }

  async function saveCacheDb(val, nicheOpt) {
    const n = nicheOpt || state.niche || 'EDUKASI';
    const key = getKey(n);
    state.aiMap[n] = val || '';
    try { localStorage.setItem(LS_PREFIX + n, val || ''); } catch (e) {}
    try {
      const db = await openDb();
      await new Promise((res, rej) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(val, key);
        tx.oncomplete = () => res();
        tx.onerror = () => rej(tx.error);
      });
    } catch (e) {}
  }

  async function getCachedAvatar(nicheOpt) {
    const n = nicheOpt || state.niche || 'EDUKASI';
    if (state.aiMap[n]) return state.aiMap[n];
    try {
      const lsVal = localStorage.getItem(LS_PREFIX + n);
      if (lsVal) { state.aiMap[n] = lsVal; return lsVal; }
    } catch (e) {}
    try {
      const db = await openDb();
      const val = await new Promise((res) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(getKey(n));
        req.onsuccess = () => res(req.result || null);
        req.onerror = () => res(null);
      });
      if (val) { state.aiMap[n] = val; return val; }
    } catch (e) {}
    return null;
  }



    async function clearCachedAvatar(nicheOpt) {
    const n = nicheOpt || state.niche || 'EDUKASI';
    delete state.aiMap[n];
    try { localStorage.removeItem(LS_PREFIX + n); } catch (e) {}
    try {
      const db = await openDb();
      await new Promise((res) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(getKey(n));
        tx.oncomplete = () => res();
        tx.onerror = () => res();
      });
    } catch (e) {}
  }


  function buildStudioPrompt(opts) {
    const cfg = (typeof opts === 'string') ? { username: opts } : (opts || {});
    const niche = cfg.niche || state.niche || 'EDUKASI';
    const ratio = cfg.ratio || state.ratio || '9:16';
    const rawUser = (cfg.username || '@creatortiktok').trim();
    const handle = rawUser.startsWith('@') ? rawUser : ('@' + rawUser);

    let tagline = 'Belajar • Berkarya • Bertumbuh';
    let roomTone = 'red, blue, and warm studio RGB lighting, modern dark wall panels, bookshelves with books, indoor plants, and dual studio monitors in the background.';
    if (niche === 'HIBURAN') {
      tagline = 'Musik • Seru • Hiburan Live';
      roomTone = 'vibrant red, neon magenta, and electric blue RGB studio lighting, acoustic wall panels, ambient live party glow, and studio monitors.';
    } else if (niche === 'JUALAN') {
      tagline = 'Promo • Review • Spill Produk';
      roomTone = 'bright warm-white, soft blue, and red accent commercial studio lighting, neat aesthetic product display shelves with plants, crisp studio softbox lighting.';
    }

    return [
      'Keep the exact same person face, facial features, skin tone, warm smile, glasses if present, and hair or hijab identity from the uploaded reference photo.',
      'Photorealistic ' + ratio + ' medium-full portrait of this Indonesian TikTok content creator sitting in a black ergonomic gaming chair behind a clean wooden live-streaming desk, looking warmly at the camera with one hand gesturing naturally.',
      'Wearing a stylish black casual hoodie featuring a clean glowing "' + handle + '" logo on the chest, matching the person hijab or hair from the reference photo.',
      'On the wooden desk: a black podcast condenser microphone on a boom arm coming from the left, a smartphone mounted on a mini desk tripod on the front-left displaying a live stream preview, a golden TikTok creator trophy plaque with TikTok musical note emblem engraved "' + handle + '", a stack of neat content notebooks, a black ceramic mug printed "' + handle + '", and an open sleek laptop with "' + handle + '" sticker on the right.',
      'On the dark studio wall behind the creator: a large glowing white and cyan LED neon sign displaying "' + handle + '" with smaller glowing text "' + tagline + '" underneath.',
      'Studio environment: ' + roomTone + ' Professional studio softbox key light, shallow depth of field, sharp focus on face, natural 8k photography.'
    ].join(' ');
  }
  async function copyStudioPrompt(opts) {
    const promptText = buildStudioPrompt(opts);
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(promptText);
        return promptText;
      }
    } catch (e) {}
    const ta = document.createElement('textarea');
    ta.value = promptText;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) {}
    document.body.removeChild(ta);
    return promptText;
  }

  function ensureFrame() {
    if (!state.frameEl || !document.body.contains(state.frameEl)) {
      state.frameEl = document.getElementById('studioFrame');
    }
    if (state.frameEl && (!state.imgEl || !state.frameEl.contains(state.imgEl))) {
      let img = document.getElementById('studioAvatarImg');
      if (!img) {
        img = document.createElement('img');
        img.id = 'studioAvatarImg';
        img.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:1;display:none;transition:transform 0.2s;';
        state.frameEl.insertBefore(img, state.frameEl.firstChild);
      }
      state.imgEl = img;
    }
    if (state.frameEl) initAvatarDrag();
    return state.frameEl;
  }

  function applyImgCss() {
    if (!state.imgEl) return;
    const sx = state.mirror ? -state.scale : state.scale;
    state.imgEl.style.transform = 'translate(' + state.posX + 'px,' + state.posY + 'px) scale(' + sx + ',' + state.scale + ')';
  }

  function setDisplayImage(src) {
    ensureFrame();
    if (!state.imgEl) return;
    if (src) {
      state.imgEl.src = src;
      state.imgEl.style.display = 'block';
    } else {
      state.imgEl.style.display = 'none';
    }
    applyImgCss();
  }

  function resizeToBase64(input, maxDim) {
    const dim = maxDim || 1080;
    return new Promise((resolve, reject) => {
      const loadImg = (src) => {
        const img = new Image();
        if (typeof src === 'string' && src.indexOf('http') === 0) img.crossOrigin = 'anonymous';
        img.onload = () => {
          let w = img.naturalWidth || img.width;
          let h = img.naturalHeight || img.height;
          if (!w || !h) return reject(new Error('Dimensi foto tidak valid.'));
          if (w > dim || h > dim) {
            if (w > h) { h = Math.round((h * dim) / w); w = dim; }
            else { w = Math.round((w * dim) / h); h = dim; }
          }
          const c = document.createElement('canvas');
          c.width = w; c.height = h;
          c.getContext('2d').drawImage(img, 0, 0, w, h);
          const mime = typeof src === 'string'
            ? (src.match(/^data:(image\/(?:png|webp));/i)?.[1] || '')
            : '';
          const sourceType = input && typeof input === 'object' && input.type
            ? input.type.toLowerCase()
            : mime;
          const outputType = sourceType === 'image/png' || sourceType === 'image/webp'
            ? sourceType : 'image/jpeg';
          resolve(c.toDataURL(outputType, 0.88));
        };
        img.onerror = () => reject(new Error('Gagal membaca foto.'));
        img.src = src;
      };
      if (typeof input === 'string') return loadImg(input);
      const r = new FileReader();
      r.onload = (e) => loadImg(e.target.result);
      r.onerror = () => reject(new Error('Gagal memuat file foto.'));
      r.readAsDataURL(input);
    });
  }

   async function init(sel) {
    const cvs = sel ? document.querySelector(sel) : null;
    if (cvs) cvs.remove();
    ensureFrame();
    if (!state.faceSrc) {
      try { state.faceSrc = localStorage.getItem(LS_ORIG_FACE) || ''; } catch (e) {}
    }
    const cached = await getCachedAvatar(state.niche);
    if (cached) setDisplayImage(cached);
    else if (state.faceSrc) setDisplayImage(state.faceSrc);
  }

  async function setFaceImage(src) {
    state.faceSrc = src || '';
    if (!src) return;
    try { localStorage.setItem(LS_ORIG_FACE, src); } catch (e) {}
    const cached = await getCachedAvatar(state.niche);
    if (!cached) setDisplayImage(src);
  }

  async function useOriginalPhoto() {
    await clearCachedAvatar(state.niche);
    if (!state.faceSrc) {
      try { state.faceSrc = localStorage.getItem(LS_ORIG_FACE) || ''; } catch (e) {}
    }
    if (state.faceSrc) setDisplayImage(state.faceSrc);
    return state.faceSrc;
  }

  function uploadCustomStudioPhoto(file) {
    return new Promise((resolve, reject) => {
      if (!file) return reject(new Error('File kosong'));
      resizeToBase64(file, 1080).then(async (b64) => {
        await saveCacheDb(b64, state.niche);
        setDisplayImage(b64);
        resolve(b64);
      }).catch(reject);
    });
  }

  async function setNiche(n) {
    state.niche = n || 'EDUKASI';
    const cached = await getCachedAvatar(state.niche);
    if (cached) setDisplayImage(cached);
    else if (state.faceSrc) setDisplayImage(state.faceSrc);
  }

  function setAspectRatio(ratio) {
    state.ratio = (ratio === '16:9') ? '16:9' : '9:16';
    const frame = ensureFrame();
    if (!frame) return;
    if (state.ratio === '16:9') {
      frame.style.width = '100%';
      frame.style.maxWidth = '310px';
      frame.style.aspectRatio = '16/9';
    } else {
      frame.style.width = '176px';
      frame.style.maxWidth = '';
      frame.style.aspectRatio = '9/16';
    }
  }

  function setBackground(type, val) {
    const frame = ensureFrame();
    if (!frame) return;
    let bgVal = val, bgType = type;
    if (arguments.length === 1) {
      bgVal = type;
      bgType = (typeof type === 'string' && type.indexOf('gradient') !== -1) ? 'grad' : 'image';
    }
    if (!bgVal) { frame.style.backgroundImage = ''; return; }
    if (bgType === 'grad') frame.style.backgroundImage = bgVal;
    else {
      frame.style.backgroundImage = 'url(' + bgVal + ')';
      frame.style.backgroundSize = 'cover';
      frame.style.backgroundPosition = 'center';
    }
  }

  function ensureAudioGraph() {
    if (state.audioContext && state.analyser) return state.audioContext;
    const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextCtor) throw new Error('Web Audio API tidak tersedia di perangkat ini.');
    state.audioContext = new AudioContextCtor();
    state.analyser = state.audioContext.createAnalyser();
    state.analyser.fftSize = 128;
    state.analyser.smoothingTimeConstant = 0.78;
    const silentOutput = state.audioContext.createGain();
    silentOutput.gain.value = 0;
    state.analyser.connect(silentOutput);
    silentOutput.connect(state.audioContext.destination);
    drawVisualizer();
    return state.audioContext;
  }

  function connectMediaElement(el) {
    if (!el || el.__studioAudioSource) return;
    const context = ensureAudioGraph();
    const source = context.createMediaElementSource(el);
    source.connect(state.analyser);
    source.connect(context.destination);
    el.__studioAudioSource = source;
  }

  async function startMicMonitoring() {
    if (state.micStream) return true;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Akses mikrofon tidak tersedia. Buka aplikasi melalui HTTPS atau aplikasi native.');
    }
    const context = ensureAudioGraph();
    state.micStream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
    });
    state.micAnalyser = context.createAnalyser();
    state.micAnalyser.fftSize = 256;
    state.micWave = new Uint8Array(state.micAnalyser.fftSize);
    state.micSource = context.createMediaStreamSource(state.micStream);
    state.micSource.connect(state.micAnalyser);
    state.micAnalyser.connect(state.analyser);
    await context.resume();
    const status = document.getElementById('hostMicStatus');
    if (status) {
      status.textContent = 'Mikrofon aktif • suara host menggerakkan avatar';
      status.style.color = '#34d399';
    }
    const button = document.getElementById('btnHostMicMonitor');
    if (button) button.textContent = '⏹️ Matikan Mic & Lip-Sync';
    drawVisualizer();
    return true;
  }

  function stopMicMonitoring() {
    if (state.micSource) state.micSource.disconnect();
    state.micSource = null;
    if (state.micStream) state.micStream.getTracks().forEach((track) => track.stop());
    state.micStream = null;
    state.micAnalyser = null;
    state.micWave = null;
    state.micSpeaking = false;
    const avatar = document.getElementById('studioHostAvatar');
    if (avatar) avatar.classList.remove('speaking');
    const status = document.getElementById('hostMicStatus');
    if (status) {
      status.textContent = 'Mikrofon belum diaktifkan';
      status.style.color = '#94a3b8';
    }
    const button = document.getElementById('btnHostMicMonitor');
    if (button) button.textContent = '🎙️ Aktifkan Mic & Lip-Sync';
  }

  function drawVisualizer() {
    if (state.visualizerFrame) return;
    const canvas = document.getElementById('studioAudioCanvas');
    if (!canvas || !state.analyser) return;
    const context = canvas.getContext('2d');
    if (!context) return;
    const analyser = state.analyser;
    const bins = new Uint8Array(analyser.frequencyBinCount);
    const draw = () => {
      state.visualizerFrame = requestAnimationFrame(draw);
      const bounds = canvas.getBoundingClientRect();
      const ratio = window.devicePixelRatio || 1;
      const width = Math.max(1, Math.round(bounds.width * ratio));
      const height = Math.max(1, Math.round(bounds.height * ratio));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      analyser.getByteFrequencyData(bins);
      context.clearRect(0, 0, width, height);
      const barWidth = width / bins.length;
      const gradient = context.createLinearGradient(0, height, 0, 0);
      gradient.addColorStop(0, '#2dd4bf');
      gradient.addColorStop(1, '#c084fc');
      context.fillStyle = gradient;
      bins.forEach((value, index) => {
        const nativeLevel = state.nativeAudioLevel * 255 * Math.exp(-index / 10);
        const barHeight = Math.max(2, Math.max(value, nativeLevel) / 255 * height);
        context.fillRect(index * barWidth, height - barHeight, Math.max(1, barWidth - 2), barHeight);
      });
      if (state.micAnalyser && state.micWave) {
        state.micAnalyser.getByteTimeDomainData(state.micWave);
        let energy = 0;
        for (let i = 0; i < state.micWave.length; i++) {
          const sample = (state.micWave[i] - 128) / 128;
          energy += sample * sample;
        }
        state.micSpeaking = Math.sqrt(energy / state.micWave.length) > 0.035;
        const avatar = document.getElementById('studioHostAvatar');
        if (avatar) avatar.classList.toggle('speaking', state.micSpeaking || state.speaking);
      } else {
        const avatar = document.getElementById('studioHostAvatar');
        if (avatar) avatar.classList.toggle('speaking', state.nativeMicLevel > 0.035 || state.speaking);
      }
    };
    draw();
  }

  function setHostGender(gender) {
    state.hostGender = gender === 'female' ? 'female' : 'male';
    const avatar = document.getElementById('studioHostAvatar');
    if (avatar) {
      avatar.classList.toggle('female', state.hostGender === 'female');
      avatar.classList.toggle('male', state.hostGender === 'male');
      avatar.setAttribute('aria-label', state.hostGender === 'female' ? 'Avatar host wanita' : 'Avatar host pria');
    }
    document.querySelectorAll('.host-gender-button').forEach((button) => {
      button.classList.toggle('active', button.textContent.toLowerCase().includes(
        state.hostGender === 'female' ? 'cewek' : 'cowok'
      ));
    });
  }

  function bindAudioElement(el) {
    if (!el) return;
    if (el.dataset.avBound) return;
    el.dataset.avBound = '1';
    el.addEventListener('play', () => {
      connectMediaElement(el);
      if (state.audioContext && state.audioContext.state === 'suspended') {
        state.audioContext.resume().catch((error) => console.error('Gagal mengaktifkan audio studio:', error));
      }
      startSpeaking();
      drawVisualizer();
    });
    el.addEventListener('pause', stopSpeaking);
    el.addEventListener('ended', stopSpeaking);
  }

  function startSpeaking() {
    state.speaking = true;
    const frame = ensureFrame();
    if (frame) frame.style.boxShadow = '0 0 18px rgba(52,211,153,0.75)';
    const avatar = document.getElementById('studioHostAvatar');
    if (avatar) avatar.classList.add('speaking');
  }

  function reactToAudience(message) {
    const avatar = document.getElementById('studioHostAvatar');
    if (!avatar) return;
    const bubble = document.getElementById('studioHostAvatarBubble');
    if (bubble && typeof message === 'string' && message.trim()) {
      bubble.textContent = message.trim();
    } else if (bubble && !bubble.textContent) {
      bubble.textContent = 'Terima kasih!';
    }
    avatar.classList.remove('reacting');
    void avatar.offsetWidth;
    avatar.classList.add('reacting');
    startSpeaking();
    clearTimeout(state.reactionTimer);
    state.reactionTimer = setTimeout(() => {
      avatar.classList.remove('reacting');
      stopSpeaking();
    }, 1400);
  }

  function stopSpeaking() {
    state.speaking = false;
    const frame = ensureFrame();
    if (frame) frame.style.boxShadow = 'none';
    if (!state.micSpeaking) {
      const avatar = document.getElementById('studioHostAvatar');
      if (avatar) avatar.classList.remove('speaking');
    }
  }
  return {
    getCachedAvatar, clearCachedAvatar, buildStudioPrompt, copyStudioPrompt,
    init, setFaceImage, useOriginalPhoto, uploadCustomStudioPhoto,
    setAspectRatio, setBackground, bindAudioElement, connectMediaElement,
    startMicMonitoring, stopMicMonitoring, setHostGender, startSpeaking, stopSpeaking, reactToAudience,
    isMicMonitoring: () => Boolean(state.micStream),
    setNativeAudioLevels: (playback, microphone) => {
      state.nativeAudioLevel = Math.max(0, Math.min(1, Number(playback) || 0));
      state.nativeMicLevel = Math.max(0, Math.min(1, Number(microphone) || 0));
      try {
        ensureAudioGraph();
        drawVisualizer();
      } catch (error) {
        console.error('Gagal memperbarui visualizer audio native:', error);
      }
    },
    setNiche,
    setHostStyle: (s) => { state.style = s || 'Mentor Edukasi'; },
    setMirror: (isLeft) => { state.mirror = Boolean(isLeft); applyImgCss(); },
    setTransform: (t) => {
      const cfg = t || {};
      if (typeof cfg.posX === 'number') state.posX = cfg.posX;
      if (typeof cfg.posY === 'number') state.posY = cfg.posY;
      if (typeof cfg.scale === 'number') state.scale = cfg.scale;
      applyImgCss();
    }
  };
})();
window.AvatarStudio = AvatarStudio;

