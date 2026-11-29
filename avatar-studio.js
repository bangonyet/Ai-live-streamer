(function(global) {
  'use strict';

  const BG_MAP = {
    EDUKASI: 'Studio-education.jpg?v=2',
    HIBURAN: 'Studio-hiburan musik.jpeg?v=2',
    JUALAN: 'studio-jualan.jpeg?v=2'
  };

  const GRADIO_CDN = 'https://' + 'cdn.jsdelivr.net/npm/@gradio/client@1.6.0/dist/index.min.js';

  const FREE_HF_SPACES = [
    {
      name: 'Dentro/face-swap',
      endpoint: '/predict',
      buildArgs: function(src, dst) { return [src, 1, dst, 1]; }
    },
    {
      name: 'InsightWhispersAI/FaceSwap',
      endpoint: '/predict',
      buildArgs: function(src, dst) { return [src, dst, 0.5, true]; }
    },
    {
      name: 'BLACKHOOL/Roop-face-swap',
      endpoint: '/predict',
      buildArgs: function(src, dst) { return [src, dst, true]; }
    },
    {
      name: 'felixrosberg/face-swap',
      endpoint: '/predict',
      buildArgs: function(src, dst) { return [src, dst, true]; }
    },
    {
      name: 'tonyassi/face-swap',
      endpoint: '/predict',
      buildArgs: function(src, dst) { return [src, dst]; }
    }
  ];

  class AIFaceSwapStudio {
    constructor() {
      this.canvas = null;
      this.ctx = null;
      this.swappedImg = null;
      this.baseImg = null;
      this.faceDataUrl = null;
      this.niche = 'EDUKASI';
      this.hostStyle = 'Mentor Edukasi';
      this.isSpeaking = false;
      this.energy = 0;
      this.clock = 0;
      this.isSwapping = false;
      this.swapCache = new Map();

      this.rig = {
        headScale: 1,
        bodyScale: 1,
        cameraAngle: 'medium',
        posX: 0,
        posY: 0,
        yawAngle: 0,
        mirrorX: false
      };
    }

    async init(sel) {
      this.canvas = document.querySelector(sel);
      if (!this.canvas) return;
      this.ctx = this.canvas.getContext('2d');
      await this._loadBaseTemplate(BG_MAP[this.niche]);
      const loop = () => {
        this.clock += 0.016;
        this._render();
        requestAnimationFrame(loop);
      };
      loop();
    }

    _loadBaseTemplate(url) {
      return new Promise(res => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          this.baseImg = img;
          res(img);
        };
        img.onerror = () => res(null);
        img.src = url;
      });
    }

    async setFaceImage(src) {
      if (!src) return false;
      if (this.faceDataUrl === src && this.swappedImg) return true;
      this.faceDataUrl = src;
      await this._runAIFaceSwap();
      return true;
    }
    async _toBlob(src) {
      if (!src) return null;
      const r = await fetch(src);
      return await r.blob();
    }

    async _resizeImageBlob(src, maxSide = 768) {
      return new Promise(resolve => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
          const c = document.createElement('canvas');
          c.width = Math.round(img.width * scale);
          c.height = Math.round(img.height * scale);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          c.toBlob(blob => resolve(blob), 'image/jpeg', 0.9);
        };
        img.onerror = async () => resolve(await this._toBlob(src));
        img.src = src;
      });
    }

     async _toDataUrl(src, maxSide = 768) {
      return new Promise(resolve => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
          const c = document.createElement('canvas');
          c.width = Math.round(img.width * scale);
          c.height = Math.round(img.height * scale);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          resolve(c.toDataURL('image/jpeg', 0.88));
        };
        img.onerror = () => resolve(src);
        img.src = src;
      });
    }

    async _runAIFaceSwap() {
      if (!this.faceDataUrl || !this.baseImg || this.isSwapping) return;

      const cacheKey = this.faceDataUrl.slice(0, 60) + '_' + this.baseImg.src;
      if (this.swapCache.has(cacheKey)) {
        this.swappedImg = this.swapCache.get(cacheKey);
        const sub = document.getElementById('studioSubCaption');
        if (sub) sub.innerText = '✅ Wajah Host Menyatu (Mode Instan)';
        return;
      }

      this.isSwapping = true;
      const sub = document.getElementById('studioSubCaption');
      if (sub) sub.innerText = '⏳ AI sedang menyatukan wajah ke studio...';

      let success = false;
      try {
        const sourceImage = await this._toDataUrl(this.faceDataUrl, 640);
        const targetImage = await this._toDataUrl(this.baseImg.src, 896);

        const resp = await fetch('/api/faceswap', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ sourceImage, targetImage })
        });

        const data = await resp.json();
        if (data && data.ok && data.url) {
          const outImg = new Image();
          outImg.crossOrigin = 'anonymous';
          await new Promise((ok, err) => {
            outImg.onload = ok;
            outImg.onerror = err;
            outImg.src = data.url;
          });
          this.swappedImg = outImg;
          this.swapCache.set(cacheKey, outImg);
          if (sub) sub.innerText = '✅ Wajah Realistis Berhasil Menyatu!';
          success = true;
        }
      } catch (err) {
        console.error('API faceswap error:', err);
      }

      if (!success && sub) {
        sub.innerText = '⚠️ Server AI gratis antre penuh, coba lagi sebentar';
      }
      this.isSwapping = false;
    }


      this.isSwapping = true;
      const sub = document.getElementById('studioSubCaption');
      if (sub) sub.innerText = '⏳ AI sedang menyatukan wajah ke studio...';

      let success = false;
      try {
        const mod = await import(GRADIO_CDN);
        const Client = mod.Client;
        const srcBlob = await this._resizeImageBlob(this.faceDataUrl, 640);
        const dstBlob = await this._resizeImageBlob(this.baseImg.src, 896);

        for (let i = 0; i < FREE_HF_SPACES.length; i++) {
          const space = FREE_HF_SPACES[i];
          try {
            if (sub) sub.innerText = '⏳ Mencoba Server AI Gratis (' + (i + 1) + '/' + FREE_HF_SPACES.length + ')...';
            const app = await Client.connect(space.name);
            const args = space.buildArgs(srcBlob, dstBlob);
            const res = await app.predict(space.endpoint, args);
            const firstItem = (res && Array.isArray(res.data)) ? res.data.at(0) : null;
            const outUrl = (firstItem && firstItem.url) ? firstItem.url : (typeof firstItem === 'string' ? firstItem : null);

            if (outUrl) {
              const outImg = new Image();
              outImg.crossOrigin = 'anonymous';
              await new Promise((ok, err) => {
                outImg.onload = ok;
                outImg.onerror = err;
                outImg.src = outUrl;
              });
              this.swappedImg = outImg;
              this.swapCache.set(cacheKey, outImg);
              if (sub) sub.innerText = '✅ Wajah Realistis Berhasil Menyatu!';
              success = true;
              break;
            }
          } catch (e) {
            console.warn('Server ' + space.name + ' penuh/gagal, lanjut cadangan:', e);
          }
        }
      } catch (err) {
        console.error('Gradio client error:', err);
      }

      if (!success && sub) {
        sub.innerText = '⚠️ Semua server AI gratis sedang antre penuh, coba klik ulang sebentar lagi';
      }
      this.isSwapping = false;
    }
    _render() {
      if (!this.ctx || !this.canvas) return;
      const ctx = this.ctx;
      const W = this.canvas.width;
      const H = this.canvas.height;
      const t = this.clock;

      const targetE = this.isSpeaking ? (0.3 + Math.abs(Math.sin(t * 14)) * 0.7) : 0;
      this.energy += (targetE - this.energy) * 0.3;

      ctx.clearRect(0, 0, W, H);

      if (!this.faceDataUrl && global.savedAvatarData && global.savedAvatarData.src && !this.isSwapping) {
        this.setFaceImage(global.savedAvatarData.src);
      }

      const activeImg = this.swappedImg || this.baseImg;
      if (activeImg) {
        const zoom = this.rig.cameraAngle === 'closeup' ? 1.28 : (this.rig.cameraAngle === 'wide' ? 0.92 : 1.0);
        const sc = (this.rig.bodyScale || 1) * zoom;
        const r = Math.max(W / activeImg.width, H / activeImg.height) * sc;
        const nw = activeImg.width * r;
        const nh = activeImg.height * r;

        const isMirrored = Boolean(this.rig.mirrorX || (this.rig.yawAngle !== undefined && this.rig.yawAngle < 0));
        const offsetX = (this.rig.posX || 0) * 1.5;
        const dy = (H - nh) / 2 + (this.rig.posY || 0) * 1.5 + Math.sin(t * 2.1) * 2.5;

        ctx.save();
        if (isMirrored) {
          ctx.translate(W + offsetX, 0);
          ctx.scale(-1, 1);
          const dxMirror = (W - nw) / 2;
          ctx.drawImage(activeImg, dxMirror, dy, nw, nh);
          if (this.energy > 0.05) {
            ctx.globalAlpha = 0.25;
            ctx.drawImage(activeImg, dxMirror, dy + this.energy * 3.5, nw, nh);
          }
        } else {
          const dx = (W - nw) / 2 + offsetX;
          ctx.drawImage(activeImg, dx, dy, nw, nh);
          if (this.energy > 0.05) {
            ctx.globalAlpha = 0.25;
            ctx.drawImage(activeImg, dx, dy + this.energy * 3.5, nw, nh);
          }
        }
        ctx.restore();
      }

      if (this.isSwapping) {
        ctx.fillStyle = 'rgba(6,9,19,0.65)';
        ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = '#38bdf8';
        ctx.font = 'bold 18px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('⏳ AI Menyatukan Wajah...', W / 2, H / 2);
      }
    }

    async setNiche(n) {
      const nextNiche = n || 'EDUKASI';
      if (this.niche === nextNiche && this.baseImg) return;
      this.niche = nextNiche;
      this.swappedImg = null;
      await this._loadBaseTemplate(BG_MAP[this.niche]);
      if (this.faceDataUrl) await this._runAIFaceSwap();
    }

    applyNichePreset(n) {
      this.setNiche(n);
      return { defaultPosY: 0, defaultScale: 1, defaultDeskCut: 0.62 };
    }

    setHostStyle(s) { this.hostStyle = s; }
    setRig(o) { Object.assign(this.rig, o); }
    setTransform(o) { Object.assign(this.rig, o); }
    setMirror(isMirrored) {
      this.rig.mirrorX = Boolean(isMirrored);
      this.rig.yawAngle = this.rig.mirrorX ? -1 : 1;
    }
    setWearable() {}
    setActiveProduct() {}
    bindAudioElement() {}
    setAspectRatio(r) {
      if (this.canvas) {
        this.canvas.width = r === '16:9' ? 960 : 540;
        this.canvas.height = r === '16:9' ? 540 : 960;
      }
    }
    startSpeaking() { this.isSpeaking = true; }
    stopSpeaking() { this.isSpeaking = false; }

    async uploadCustomBackground(f) {
      const u = f instanceof Blob ? URL.createObjectURL(f) : f;
      this.swappedImg = null;
      await this._loadBaseTemplate(u);
      if (this.faceDataUrl) await this._runAIFaceSwap();
      return { ok: true, hideFurniture: true };
    }
  }

  global.AvatarStudio = new AIFaceSwapStudio();
})(window);
