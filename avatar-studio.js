const AvatarStudio = (() => {
  const KEY_STORAGE = 'BYOK_USER_API_KEY_V1';
  const AVATAR_CACHE = 'AVATAR_STUDIO_CACHE_V1';

  function getSavedKey() {
    return localStorage.getItem(KEY_STORAGE) || '';
  }

  function saveKey(key) {
    if (key && key.trim()) {
      localStorage.setItem(KEY_STORAGE, key.trim());
    }
  }

  function getCachedAvatar() {
    return localStorage.getItem(AVATAR_CACHE) || null;
  }

  function clearCachedAvatar() {
    localStorage.removeItem(AVATAR_CACHE);
  }

  function showBannerError(containerEl, rawServerMessage) {
    if (!containerEl) return;
    containerEl.style.display = 'block';
    containerEl.style.background = '#3b0d0d';
    containerEl.style.border = '1px solid #ef4444';
    containerEl.style.color = '#fecaca';
    containerEl.style.padding = '12px';
    containerEl.style.borderRadius = '8px';
    containerEl.style.fontSize = '13px';
    containerEl.style.wordBreak = 'break-word';
    containerEl.textContent = `Server API: ${rawServerMessage}`;
  }

  function clearBannerError(containerEl) {
    if (!containerEl) return;
    containerEl.style.display = 'none';
    containerEl.textContent = '';
  }

  function compressPhoto(file, maxDim = 768) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          let w = img.width;
          let h = img.height;
          if (w > maxDim || h > maxDim) {
            if (w > h) {
              h = Math.round((h * maxDim) / w);
              w = maxDim;
            } else {
              w = Math.round((w * maxDim) / h);
              h = maxDim;
            }
          }
          const cvs = document.createElement('canvas');
          cvs.width = w;
          cvs.height = h;
          const ctx = cvs.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          resolve(cvs.toDataURL('image/jpeg', 0.85));
        };
        img.onerror = () => reject(new Error('Gagal membaca file foto.'));
        img.src = e.target.result;
      };
      reader.onerror = () => reject(new Error('Gagal memuat file.'));
      reader.readAsDataURL(file);
    });
  }

  async function generateStudioAvatar({
    file,
    userKey,
    nichePrompt,
    errorBoxEl,
    forceRegenerate = false
  }) {
    clearBannerError(errorBoxEl);

    const cached = getCachedAvatar();
    if (cached && !forceRegenerate) {
      return cached;
    }

    const activeKey = (userKey || getSavedKey()).trim();
    if (!activeKey) {
      const msg = 'Masukkan Token Hugging Face (hf_...) atau Gemini API Key (AIza...) dulu.';
      showBannerError(errorBoxEl, msg);
      throw new Error(msg);
    }

    saveKey(activeKey);

    if (!file) {
      const msg = 'Pilih foto wajah terlebih dahulu.';
      showBannerError(errorBoxEl, msg);
      throw new Error(msg);
    }

    const base64Photo = await compressPhoto(file, 768);
    const fullPrompt =
      nichePrompt ||
      'Keep the exact same person identity and facial features from the input photo, realistic live streamer studio portrait, clean modern background, natural studio lighting, sharp focus, 8k photo';
    const res = await fetch('/api/faceswap', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userKey: activeKey,
        imageBase64: base64Photo,
        prompt: fullPrompt
      })
    });

    const data = await res.json().catch(() => ({
      error: `HTTP ${res.status}: Respons server tidak valid.`
    }));

    if (!res.ok || !data.image) {
      const exactServerErr = data.error || `Gagal memproses (Status ${res.status})`;
      showBannerError(errorBoxEl, exactServerErr);
      throw new Error(exactServerErr);
    }

    try {
      localStorage.setItem(AVATAR_CACHE, data.image);
    } catch (storageErr) {
      showBannerError(
        errorBoxEl,
        'Memori browser HP penuh, foto berhasil dibuat tapi gagal disimpan permanen.'
      );
    }

    return data.image;
  }

  return {
    getSavedKey,
    saveKey,
    getCachedAvatar,
    clearCachedAvatar,
    generateStudioAvatar
  };
})();

window.AvatarStudio = AvatarStudio;
