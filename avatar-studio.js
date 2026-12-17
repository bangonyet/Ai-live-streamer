const AvatarStudio = (() => {
  const KEY_STORAGE = 'BYOK_USER_API_KEY_V1';
  const HF_URL_STORAGE = 'BYOK_HF_URL_V1';
  const AVATAR_CACHE = 'AVATAR_STUDIO_CACHE_V1';

  const state = {
    frameEl: null,
    imgEl: null,
    faceSrc: '',
    mirror: false,
    scale: 1,
    posX: 0,
    posY: 0,
    speaking: false
  };

  function getSavedKey() { return localStorage.getItem(KEY_STORAGE) || ''; }
  function saveKey(k) { if (k && k.trim()) localStorage.setItem(KEY_STORAGE, k.trim()); }
  function getSavedHfUrl() { return localStorage.getItem(HF_URL_STORAGE) || ''; }
  function saveHfUrl(u) { if (u && u.trim()) localStorage.setItem(HF_URL_STORAGE, u.trim()); }
  function getCachedAvatar() { return localStorage.getItem(AVATAR_CACHE) || null; }
  function clearCachedAvatar() { localStorage.removeItem(AVATAR_CACHE); }

  function buildStudioPrompt(username) {
    const u = (username || '@creatortiktok').trim();
    const handle = u.startsWith('@') ? u : '@' + u;
    return [
      'Keep the exact same person face, hair, and facial identity from the input photo.',
      'Vertical 9:16 photorealistic 8k portrait of this creator sitting in a black ergonomic gaming chair behind a wooden live-streaming studio desk, smiling warmly toward the camera.',
      'Wearing a stylish black hoodie with a clean white "' + handle + '" logo printed on the chest.',
      'On the wooden desk: a professional podcast microphone on a boom arm coming from the left, an open laptop on the right with "' + handle + '" sticker on its lid, a black ceramic mug printed with "' + handle + '", a neat stack of content creator books on the front left, a small gold creator award trophy, and a smartphone on a mini tripod in the left foreground showing a live stream preview.',
      'Studio background: a large glowing white LED neon sign on the dark wall reading "' + handle + '", modern shelves with plants, warm accent lamps, and vibrant red and blue RGB studio rim lighting, shallow depth of field.'
    ].join(' ');
  }

  function showBannerError(el, msg) {
    if (!el) return;
    el.style.display = 'block';
    el.style.cssText += ';background:#3b0d0d;border:1px solid #ef4444;color:#fecaca;padding:10px;border-radius:8px;font-size:12px;word-break:break-word;margin-top:8px;text-align:left;';
    el.textContent = 'Server API: ' + msg;
  }

  function clearBannerError(el) {
    if (!el) return;
    el.style.display = 'none';
    el.textContent = '';
  }

  function applyImgCss() {
    if (!state.imgEl) return;
    const sx = state.mirror ? -state.scale : state.scale;
    state.imgEl.style.transform = 'translate(' + state.posX + 'px,' + state.posY + 'px) scale(' + sx + ',' + state.scale + ')';
  }

  function setDisplayImage(src) {
    state.faceSrc = src || '';
    if (!state.imgEl) return;
    if (src) {
      state.imgEl.src = src;
      state.imgEl.style.display = 'block';
    } else {
      state.imgEl.style.display = 'none';
    }
    applyImgCss();
  }

  function resizeToBase64(input, maxDim = 768) {
    return new Promise((resolve, reject) => {
      const loadImg = (src) => {
        const img = new Image();
        img.onload = () => {
          let w = img.width, h = img.height;
          if (w > maxDim || h > maxDim) {
            if (w > h) { h = Math.round((h * maxDim) / w); w = maxDim; }
            else { w = Math.round((w * maxDim) / h); h = maxDim; }
          }
          const c = document.createElement('canvas');
          c.width = w; c.height = h;
          c.getContext('2d').drawImage(img, 0, 0, w, h);
          resolve(c.toDataURL('image/jpeg', 0.85));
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

  async function generateStudioAvatar({ file, userKey, hfUrl, username, errorBoxEl, forceRegenerate = false }) {
    clearBannerError(errorBoxEl);
    const cached = getCachedAvatar();
    if (cached && !forceRegenerate) {
      setDisplayImage(cached);
      return cached;
    }

    const activeKey = (userKey || getSavedKey()).trim();
    const activeHfUrl = (hfUrl || getSavedHfUrl()).trim();
    if (!activeKey) {
      const m = 'Masukkan Gemini API Key (AIza...) atau Token HF (hf_...) dulu.';
      showBannerError(errorBoxEl, m);
      throw new Error(m);
    }
    saveKey(activeKey);
    if (activeHfUrl) saveHfUrl(activeHfUrl);

    const srcInput = file || state.faceSrc;
    if (!srcInput) {
      const m = 'Scan atau upload foto wajah di Tahap 2 terlebih dahulu.';
      showBannerError(errorBoxEl, m);
      throw new Error(m);
    }
    const base64Photo = await resizeToBase64(srcInput, 768);
    const prompt = buildStudioPrompt(username);

    const res = await fetch('/api/faceswap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userKey: activeKey, hfUrl: activeHfUrl, imageBase64: base64Photo, prompt })
    });
    const data = await res.json().catch(() => ({ error: 'HTTP ' + res.status + ': Respons server tidak valid.' }));
    if (!res.ok || !data.image) {
      const err = data.error || ('Gagal memproses AI (Status ' + res.status + ')');
      showBannerError(errorBoxEl, err);
      throw new Error(err);
    }
    try { localStorage.setItem(AVATAR_CACHE, data.image); } catch (e) {}
    setDisplayImage(data.image);
    return data.image;
  }

  async function init(sel) {
    const cvs = document.querySelector(sel);
    if (cvs) cvs.remove();
    state.frameEl = document.getElementById('studioFrame');
    let img = document.getElementById('studioAvatarImg');
    if (!img && state.frameEl) {
      img = document.createElement('img');
      img.id = 'studioAvatarImg';
      img.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:1;display:none;transition:transform .2s;';
      state.frameEl.insertBefore(img, state.frameEl.firstChild);
    }
    state.imgEl = img;
    const cached = getCachedAvatar();
    if (cached) setDisplayImage(cached);
  }

  return {
    getSavedKey, saveKey, getSavedHfUrl, saveHfUrl, getCachedAvatar, clearCachedAvatar,
    buildStudioPrompt, generateStudioAvatar, init,
    setFaceImage: (src) => { if (!getCachedAvatar()) setDisplayImage(src); else state.faceSrc = src; },
    startSpeaking: () => { state.speaking = true; if (state.frameEl) state.frameEl.style.boxShadow = '0 0 18px rgba(52,211,153,0.75)'; },
    stopSpeaking: () => { state.speaking = false; if (state.frameEl) state.frameEl.style.boxShadow = 'none'; },
    setMirror: (isLeft) => { state.mirror = Boolean(isLeft); applyImgCss(); },
    setTransform: (t = {}) => { state.posX = t.posX || 0; state.posY = t.posY || 0; state.scale = t.scale || 1; applyImgCss(); }
  };
})();
window.AvatarStudio = AvatarStudio;

