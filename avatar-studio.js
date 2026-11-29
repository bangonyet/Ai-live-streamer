(function(global) {
  'use strict';

  const BG_MAP = {
    EDUKASI: 'Studio-education.jpg?v=2',
    HIBURAN: 'Studio-hiburan musik.jpeg?v=2',
    JUALAN: 'studio-jualan.jpeg?v=2'
  };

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

    _loadImg(src) {
      return new Promise((res, rej) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => res(img);
        img.onerror = rej;
        img.src = src;
      });
    }

    async setFaceImage(src) {
      if (!src) return false;
      if (this.faceDataUrl === src && this.swappedImg) return true;
      this.faceDataUrl = src;
      await this._runLocalSeamlessSwap();
      return true;
    }
    async _runLocalSeamlessSwap() {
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
      if (sub) sub.innerText = '⏳ Menyatukan wajah ke studio...';

      try {
        const srcImg = await this._loadImg(this.faceDataUrl);
        const dstImg = this.baseImg;

        const outCanvas = document.createElement('canvas');
        outCanvas.width = dstImg.width;
        outCanvas.height = dstImg.height;
        const octx = outCanvas.getContext('2d');
        octx.drawImage(dstImg, 0, 0);

        let srcBox = { x: srcImg.width * 0.25, y: srcImg.height * 0.12, w: srcImg.width * 0.5, h: srcImg.height * 0.45 };
        let dstBox = { x: dstImg.width * 0.36, y: dstImg.height * 0.21, w: dstImg.width * 0.28, h: dstImg.height * 0.22 };
        let angle = 0;

        if (global.faceapi && global.faceapi.nets && global.faceapi.nets.tinyFaceDetector.params) {
          const opts = new global.faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.3 });
          const srcDet = await global.faceapi.detectSingleFace(srcImg, opts).withFaceLandmarks();
          const dstDet = await global.faceapi.detectSingleFace(dstImg, opts).withFaceLandmarks();

          if (srcDet) {
            const b = srcDet.detection.box;
            srcBox = { x: b.x, y: b.y, w: b.width, h: b.height };
          }
          if (dstDet) {
            const b = dstDet.detection.box;
            dstBox = { x: b.x, y: b.y, w: b.width, h: b.height };
            const leftEye = dstDet.landmarks.getLeftEye();
            const rightEye = dstDet.landmarks.getRightEye();
            angle = Math.atan2(rightEye[0].y - leftEye[0].y, rightEye[0].x - leftEye[0].x);
          }
        }

        const faceCanvas = document.createElement('canvas');
        const fw = Math.round(dstBox.w * 1.18);
        const fh = Math.round(dstBox.h * 1.22);
        faceCanvas.width = fw;
        faceCanvas.height = fh;
        const fctx = faceCanvas.getContext('2d');

        fctx.save();
        fctx.beginPath();
        fctx.ellipse(fw / 2, fh * 0.48, fw * 0.42, fh * 0.46, 0, 0, Math.PI * 2);
        fctx.closePath();
        fctx.clip();

        fctx.filter = 'contrast(0.95) brightness(0.94) saturate(0.92)';
        fctx.drawImage(
          srcImg,
          srcBox.x - srcBox.w * 0.08,
          srcBox.y - srcBox.h * 0.05,
          srcBox.w * 1.16,
          srcBox.h * 1.15,
          0, 0, fw, fh
        );
        fctx.restore();

        fctx.globalCompositeOperation = 'destination-in';
        const grad = fctx.createRadialGradient(fw / 2, fh * 0.48, fw * 0.22, fw / 2, fh * 0.48, fw * 0.46);
        grad.addColorStop(0, 'rgba(0,0,0,1)');
        grad.addColorStop(0.72, 'rgba(0,0,0,0.92)');
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        fctx.fillStyle = grad;
        fctx.fillRect(0, 0, fw, fh);

        octx.save();
        octx.translate(dstBox.x + dstBox.w / 2, dstBox.y + dstBox.h * 0.48);
        octx.rotate(angle);
        octx.drawImage(faceCanvas, -fw / 2, -fh / 2);
        octx.restore();

        const finalImg = await this._loadImg(outCanvas.toDataURL('image/jpeg', 0.92));
        this.swappedImg = finalImg;
        this.swapCache.set(cacheKey, finalImg);
        if (sub) sub.innerText = '✅ Wajah Host Berhasil Menyatu!';
      } catch (err) {
        console.error('Local blend error:', err);
        if (sub) sub.innerText = '⚠️ Gagal memproses gambar, coba unggah ulang';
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
        } else {
          const dx = (W - nw) / 2 + offsetX;
          ctx.drawImage(activeImg, dx, dy, nw, nh);
        }
        ctx.restore();
      }
    }

    async setNiche(n) {
      const nextNiche = n || 'EDUKASI';
      if (this.niche === nextNiche && this.baseImg) return;
      this.niche = nextNiche;
      this.swappedImg = null;
      await this._loadBaseTemplate(BG_MAP[this.niche]);
      if (this.faceDataUrl) await this._runLocalSeamlessSwap();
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
      if (this.faceDataUrl) await this._runLocalSeamlessSwap();
      return { ok: true, hideFurniture: true };
    }
  }

  global.AvatarStudio = new AIFaceSwapStudio();
})(window);
