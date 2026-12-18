const AvatarStudio = (() => {
  const KEY_STORAGE = 'BYOK_USER_API_KEY_V1';
  const OLD_LS_CACHE = 'AVATAR_STUDIO_CACHE_V1';
  const DB_NAME = 'AVATAR_STUDIO_IDB_V1';
  const STORE_NAME = 'avatars';
  const CACHE_KEY = 'studio_main';

  const state = {
    frameEl: null, imgEl: null, faceSrc: '', aiSrc: '',
    mirror: false, scale: 1, posX: 0, posY: 0,
    ratio: '9:16', niche: 'EDUKASI',
    style: 'Mentor Edukasi', outfit: 'natural', speaking: false
  };

  function getSavedKey() { return localStorage.getItem(KEY_STORAGE) || ''; }
  function saveKey(k) { if (k && k.trim()) localStorage.setItem(KEY_STORAGE, k.trim()); }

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

  async function saveCacheDb(val) {
    state.aiSrc = val || '';
    try { localStorage.removeItem(OLD_LS_CACHE); } catch (e) {}
    try {
      const db = await openDb();
      await new Promise((res, rej) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(val, CACHE_KEY);
        tx.oncomplete = () => res();
        tx.onerror = () => rej(tx.error);
      });
    } catch (e) {}
  }

  async function getCachedAvatar() {
    if (state.aiSrc) return state.aiSrc;
    try {
      const db = await openDb();
      const val = await new Promise((res) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(CACHE_KEY);
        req.onsuccess = () => res(req.result || null);
        req.onerror = () => res(null);
      });
      if (val) { state.aiSrc = val; return val; }
    } catch (e) {}
    return null;
  }

  async function clearCachedAvatar() {
    state.aiSrc = '';
    try { localStorage.removeItem(OLD_LS_CACHE); } catch (e) {}
    try {
      const db = await openDb();
      await new Promise((res) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).delete(CACHE_KEY);
        tx.oncomplete = () => res();
        tx.onerror = () => res();
      });
    } catch (e) {}
  }

  function buildStudioPrompt(opts) {
    const cfg = (typeof opts === 'string') ? { username: opts } : (opts || {});
    const niche = cfg.niche || state.niche || 'EDUKASI';
    const outfit = cfg.outfit || state.outfit || 'natural';
    const ratio = cfg.ratio || state.ratio || '9:16';
    const rawUser = (cfg.username || '@creatortiktok').trim();
    const handle = rawUser.startsWith('@') ? rawUser : ('@' + rawUser);

    let outfitTxt = 'Wearing a stylish dark casual streamer hoodie matching the person style and hijab or hair from the input photo.';
    if (outfit === 'kemeja') outfitTxt = 'Wearing a clean modern collared shirt matching the person hijab or hair from the input photo.';
    else if (outfit === 'hoodie') outfitTxt = 'Wearing a stylish black casual hoodie with subtle cyan and pink accents matching the person face and hair from the input photo.';
    else if (outfit === 'jas') outfitTxt = 'Wearing a neat smart-casual blazer over an inner shirt matching the person identity from the input photo.';

    let tagline = 'Belajar • Berkarya • Bertumbuh';
    let roomTone = 'cyan and purple-magenta LED light strips, modern dark wall panels, bookshelves with books, indoor plants, and dual studio monitors in the background.';
    if (niche === 'HIBURAN') {
      tagline = 'Musik • Seru • Hiburan Live';
      roomTone = 'vibrant neon magenta and electric cyan RGB studio lighting, acoustic wall panels, ambient live party glow, and studio monitors.';
    } else if (niche === 'JUALAN') {
      tagline = 'Promo • Review • Spill Produk';
      roomTone = 'bright clean warm-white and soft cyan commercial studio lighting, neat aesthetic product display shelves with plants, crisp studio softbox lighting.';
    }

    return [
      'Keep the exact same person face, facial features, skin tone, warm smile, glasses if present, and hair or hijab identity from the input photo.',
      'Photorealistic ' + ratio + ' medium-full portrait of this Indonesian content creator sitting in a black ergonomic gaming chair behind a clean wooden live-streaming desk, looking warmly at the camera with one hand gesturing naturally.',
      outfitTxt,
      'On the wooden desk: a black broadcast condenser microphone on a boom arm coming from the left, a stack of neat studio notebooks, a black ceramic mug, a small potted green plant, an open sleek laptop on the right, and an open notebook with a pen in front.',
      'On the dark studio wall behind the creator: a glowing white and cyan LED neon sign displaying "' + handle + '" with smaller glowing text "' + tagline + '" underneath.',
      'Studio environment: ' + roomTone + ' Professional studio softbox key light, shallow depth of field, sharp focus on face, natural 8k photography.'
    ].join(' ');
  }

  function showBannerError(el, msg) {
    if (!el) return;
    el.style.display = 'block';
    el.style.background = '#3b0d0d';
    el.style.border = '1px solid #ef4444';
    el.style.color = '#fecaca';
    el.style.padding = '10px';
    el.style.borderRadius = '8px';
    el.style.fontSize = '12px';
    el.style.wordBreak = 'break-word';
    el.style.marginTop = '8px';
    el.style.textAlign = 'left';
    el.textContent = 'Info API: ' + msg;
  }

  function clearBannerError(el) {
    if (!el) return;
    el.style.display = 'none';
    el.textContent = '';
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
    const dim = maxDim || 768;
    return new Promise((resolve, reject) => {
      const loadImg = (src) => {
        const img = new Image();
        if (typeof src === 'string' && src.indexOf('http') === 0) {
          img.crossOrigin = 'anonymous';
        }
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
          const ctx = c.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          resolve(c.toDataURL('image/' + 'jpeg', 0.85));
        };
        img.onerror = () => reject(new Error('Gagal membaca foto wajah.'));
        img.src = src;
      };
      if (typeof input === 'string') return loadImg(input);
      const r = new FileReader();
      r.onload = (e) => loadImg(e.target.result);
      r.onerror = () => reject(new Error('Gagal memuat file foto.'));
      r.readAsDataURL(input);
    });
  }

  async function generateStudioAvatar(opts) {
    const cfg = opts || {};
    const errEl = cfg.errorBoxEl;
    clearBannerError(errEl);
    if (!cfg.forceRegenerate) {
      const cached = await getCachedAvatar();
      if (cached) { setDisplayImage(cached); return cached; }
    }
    const activeKey = (cfg.userKey || getSavedKey()).trim();
    if (!activeKey) {
      const m = 'Masukkan Gemini API Key (AIza...) dulu, atau pakai Mode Foto Asli.';
      showBannerError(errEl, m);
      throw new Error(m);
    }
    saveKey(activeKey);
    const srcInput = cfg.file || state.faceSrc;
    if (!srcInput) {
      const m = 'Scan atau upload foto wajah di Tahap 2 terlebih dahulu.';
      showBannerError(errEl, m);
      throw new Error(m);
    }
    const base64Photo = await resizeToBase64(srcInput, 768);
    const prompt = cfg.customPrompt || cfg.nichePrompt || buildStudioPrompt({
      username: cfg.username,
      niche: cfg.niche || state.niche,
      outfit: cfg.outfit || state.outfit,
      ratio: state.ratio
    });
    const apiPath = '/api/' + 'faceswap';
    const res = await fetch(apiPath, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userKey: activeKey,
        imageBase64: base64Photo,
        prompt: prompt
      })
    });
    const data = await res.json().catch(() => ({
      error: 'HTTP ' + res.status + ': Respons server tidak valid.'
    }));
    if (!res.ok || !data.image) {
      const err = data.error || ('Gagal memproses AI (Status ' + res.status + ')');
      showBannerError(errEl, err);
      throw new Error(err);
    }
    await saveCacheDb(data.image);
    setDisplayImage(data.image);
    return data.image;
  }

  async function init(sel) {
    const cvs = sel ? document.querySelector(sel) : null;
    if (cvs) cvs.remove();
    ensureFrame();
    const cached = await getCachedAvatar();
    if (cached) setDisplayImage(cached);
    else if (state.faceSrc) setDisplayImage(state.faceSrc);
  }

  async function setFaceImage(src) {
    state.faceSrc = src || '';
    if (!src) return;
    const cached = await getCachedAvatar();
    if (!cached) setDisplayImage(src);
  }

  async function useOriginalPhoto() {
    await clearCachedAvatar();
    if (state.faceSrc) setDisplayImage(state.faceSrc);
    return state.faceSrc;
  }

  function uploadCustomStudioPhoto(file) {
    return new Promise((resolve, reject) => {
      if (!file) return reject(new Error('File kosong'));
      resizeToBase64(file, 1080).then(async (b64) => {
        await saveCacheDb(b64);
        setDisplayImage(b64);
        resolve(b64);
      }).catch(reject);
    });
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
    getSavedKey, saveKey, getCachedAvatar, clearCachedAvatar,
    buildStudioPrompt, generateStudioAvatar, init, setFaceImage,
    useOriginalPhoto, uploadCustomStudioPhoto, setAspectRatio,
    setBackground, bindAudioElement, startSpeaking, stopSpeaking,
    setNiche: (n) => { state.niche = n || 'EDUKASI'; },
    setHostStyle: (s) => { state.style = s || 'Mentor Edukasi'; },
    setOutfit: (o) => { state.outfit = o || 'natural'; },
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
