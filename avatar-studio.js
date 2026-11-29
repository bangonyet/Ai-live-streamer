const AvatarStudio = (() => {
  const KEY_STORAGE = 'BYOK_USER_API_KEY_V1';
  const AVATAR_CACHE = 'AVATAR_STUDIO_CACHE_V1';
  const state = {
    frameEl: null, imgEl: null, faceSrc: '', mirror: false,
    scale: 1, posX: 0, posY: 0, speaking: false,
    wearables: { hasHeadset: true, outfit: 'default', hat: 'none', glasses: 'none' }
  };

  function getSavedKey() { return localStorage.getItem(KEY_STORAGE) || ''; }
  function saveKey(k) { if (k && k.trim()) localStorage.setItem(KEY_STORAGE, k.trim()); }
  function getCachedAvatar() { return localStorage.getItem(AVATAR_CACHE) || null; }
  function clearCachedAvatar() { localStorage.removeItem(AVATAR_CACHE); }

  function showBannerError(el, msg) {
    if (!el) return;
    el.style.display = 'block';
    el.style.cssText += ';background:#3b0d0d;border:1px solid #ef4444;color:#fecaca;padding:10px;border-radius:8px;font-size:12px;word-break:break-word;margin-top:8px;';
    el.textContent = `Server API: ${msg}`;
  }

  function clearBannerError(el) {
    if (!el) return;
    el.style.display = 'none';
    el.textContent = '';
  }

  function applyImgCss() {
    if (!state.imgEl) return;
    const sx = state.mirror ? -state.scale : state.scale;
    state.imgEl.style.transform = `translate(${state.posX}px,${state.posY}px) scale(${sx},${state.scale})`;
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
  }function resizeToBase64(input, maxDim = 768) {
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
        img.onerror = () => reject(new Error('Gagal membaca foto.'));
        img.src = src;
      };
      if (typeof input === 'string') return loadImg(input);
      const r = new FileReader();
      r.onload = (e) => loadImg(e.target.result);
      r.onerror = () => reject(new Error('Gagal memuat file.'));
      r.readAsDataURL(input);
    });
  }

  async function generateStudioAvatar({ file, userKey, hfUrl, nichePrompt, errorBoxEl, forceRegenerate = false }) {
    clearBannerError(errorBoxEl);
    const cached = getCachedAvatar();
    if (cached && !forceRegenerate) { setDisplayImage(cached); return cached; }
    const activeKey = (userKey || getSavedKey()).trim();
    if (!activeKey) {
      const m = 'Masukkan Gemini API Key (AIza...) atau Token HF (hf_...) dulu.';
      showBannerError(errorBoxEl, m); throw new Error(m);
    }
    saveKey(activeKey);
    const srcInput = file || state.faceSrc;
    if (!srcInput) {
      const m = 'Scan atau upload foto wajah di Tahap 2 terlebih dahulu.';
      showBannerError(errorBoxEl, m); throw new Error(m);
    }
    const base64Photo = await resizeToBase64(srcInput, 768);
    const prompt = nichePrompt || 'Keep the exact same person identity, realistic live streamer studio portrait, desk with podcast mic, soft RGB studio lights, sharp 8k photo';
    const res = await fetch('/api/faceswap', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ userKey: activeKey, hfUrl: hfUrl || '', imageBase64: base64Photo, prompt })
    });
    const data = await res.json().catch(() => ({ error: `HTTP ${res.status}: Respons tidak valid.` }));
    if (!res.ok || !data.image) {
      const err = data.error || `Gagal memproses (Status ${res.status})`;
      showBannerError(errorBoxEl, err); throw new Error(err);
    }
    try { localStorage.setItem(AVATAR_CACHE, data.image); } catch (e) {}
    setDisplayImage(data.image);
    return data.image;
  }
  async function init(sel) {
    const cvs = document.querySelector(sel);
    if (!cvs || !cvs.parentElement) return;
    cvs.style.display = 'none';
    state.frameEl = cvs.parentElement;
    let img = document.getElementById('studioAvatarImg');
    if (!img) {
      img = document.createElement('img');
      img.id = 'studioAvatarImg';
      img.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:1;display:none;transition:transform .2s;';
      state.frameEl.insertBefore(img, cvs);
    }
    state.imgEl = img;
    const cached = getCachedAvatar();
    if (cached) setDisplayImage(cached);
  }

  return {
    wearables: state.wearables,
    getSavedKey, saveKey, getCachedAvatar, clearCachedAvatar, generateStudioAvatar, init,
    setFaceImage: (src) => { if (!getCachedAvatar()) setDisplayImage(src); else state.faceSrc = src; },
    bindAudioElement: () => {},
    startSpeaking: () => { state.speaking = true; if (state.frameEl) state.frameEl.style.boxShadow = '0 0 18px rgba(52,211,153,0.75)'; },
    stopSpeaking: () => { state.speaking = false; if (state.frameEl) state.frameEl.style.boxShadow = 'none'; },
    setRig: (c = {}) => { if (c.headScale) { state.scale = c.headScale; applyImgCss(); } },
    setWearable: (t, v) => { if (t === 'headset') state.wearables.hasHeadset = Boolean(v); else state.wearables[t] = v; },
    setMirror: (isLeft) => { state.mirror = Boolean(isLeft); applyImgCss(); },
    setHostStyle: () => {},
    applyNichePreset: () => ({ defaultPosY: 0, defaultScale: 1, defaultDeskCut: 0.58 }),
    setBackground: (url) => { if (state.frameEl && url) state.frameEl.style.backgroundImage = `url('${url}')`; },
    uploadCustomBackground: (f) => new Promise((res) => { const u = URL.createObjectURL(f); if (state.frameEl) { state.frameEl.style.backgroundImage = `url('${u}')`; state.frameEl.style.backgroundSize = 'cover'; } res({ hideFurniture: true }); }),
    setTransform: (t = {}) => { state.posX = t.posX || 0; state.posY = t.posY || 0; state.scale = t.scale || 1; applyImgCss(); },
    setAspectRatio: () => {}
  };
})();
window.AvatarStudio = AvatarStudio;
