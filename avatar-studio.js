const AvatarStudio = (() => {
  const LS_PREFIX = 'AVATAR_STUDIO_CACHE_V1_';
  const LS_ORIG_FACE = 'AVATAR_ORIG_FACE_V1';
  const DB_NAME = 'AVATAR_STUDIO_IDB_V1';
  const STORE_NAME = 'avatars';

  const state = {
    frameEl: null, imgEl: null, faceSrc: '', aiMap: {},
    mirror: false, scale: 1, posX: 0, posY: 0,
    ratio: '9:16', niche: 'EDUKASI',
    style: 'Mentor Edukasi', speaking: false
  };

  const getKey = (n) => 'studio_' + (n || state.niche || 'EDUKASI');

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
          resolve(c.toDataURL('image/' + 'jpeg', 0.88));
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

  function bindAudioElement(el) {
    if (!el || el.dataset.avBound) return;
    el.dataset.avBound = '1';
    el.addEventListener('play', () => startSpeaking());
    el.addEventListener('pause', () => stopSpeaking());
    el.addEventListener('ended', () => stopSpeaking());
  }

  function startSpeaking() {
    state.speaking = true;
    const frame = ensureFrame();
    if (frame) frame.style.boxShadow = '0 0 18px rgba(52,211,153,0.75)';
  }

  function stopSpeaking() {
    state.speaking = false;
    const frame = ensureFrame();
    if (frame) frame.style.boxShadow = 'none';
  }
  return {
    getCachedAvatar, clearCachedAvatar, buildStudioPrompt, copyStudioPrompt,
    init, setFaceImage, useOriginalPhoto, uploadCustomStudioPhoto,
    setAspectRatio, setBackground, bindAudioElement, startSpeaking, stopSpeaking,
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

