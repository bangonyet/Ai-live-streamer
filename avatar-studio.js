(function(global) {
  'use strict';

  const BG_MAP = {
    EDUKASI: 'Studio-education.jpg?v=3',
    HIBURAN: 'Studio-hiburan musik.jpeg?v=3',
    JUALAN: 'studio-jualan.jpeg?v=3'
  };

  class HostStudioPlayer {
    constructor() {
      this.canvas = null;
      this.ctx = null;
      this.hostImg = null;
      this.baseImg = null;
      this.niche = 'EDUKASI';
      this.hostStyle = 'Mentor Edukasi';
      this.isSpeaking = false;
      this.energy = 0;
      this.clock = 0;
      this.rig = {
        headScale: 1, bodyScale: 1, cameraAngle: 'medium',
        posX: 0, posY: 0, yawAngle: 0, mirrorX: false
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
        img.onload = () => { this.baseImg = img; res(img); };
        img.onerror = () => res(null);
        img.src = url;
      });
    }
    setFaceImage(src) {
      if (!src) return false;
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        this.hostImg = img;
        const sub = document.getElementById('studioSubCaption');
        if (sub) sub.innerText = '✅ Foto Host Siap Live!';
      };
      img.src = src;
      return true;
    }

    _render() {
      if (!this.ctx || !this.canvas) return;
      const ctx = this.ctx, W = this.canvas.width, H = this.canvas.height, t = this.clock;
      const targetE = this.isSpeaking ? (0.35 + Math.abs(Math.sin(t * 13)) * 0.65) : 0;
      this.energy += (targetE - this.energy) * 0.25;
      ctx.clearRect(0, 0, W, H);

      if (!this.hostImg && global.savedAvatarData && global.savedAvatarData.src) {
        this.setFaceImage(global.savedAvatarData.src);
      }

      const activeImg = this.hostImg || this.baseImg;
      if (activeImg) {
        const zoom = this.rig.cameraAngle === 'closeup' ? 1.25 : (this.rig.cameraAngle === 'wide' ? 0.94 : 1.0);
        const sc = (this.rig.bodyScale || 1) * zoom * (1 + this.energy * 0.012);
        const r = Math.max(W / activeImg.width, H / activeImg.height) * sc;
        const nw = activeImg.width * r, nh = activeImg.height * r;
        const isMirrored = Boolean(this.rig.mirrorX || (this.rig.yawAngle !== undefined && this.rig.yawAngle < 0));
        const offsetX = (this.rig.posX || 0) * 1.5;
        const dy = (H - nh) / 2 + (this.rig.posY || 0) * 1.5 + Math.sin(t * 2.0) * 2.0 - (this.energy * 2.5);

        ctx.save();
        if (isMirrored) {
          ctx.translate(W + offsetX, 0);
          ctx.scale(-1, 1);
          ctx.drawImage(activeImg, (W - nw) / 2, dy, nw, nh);
        } else {
          ctx.drawImage(activeImg, (W - nw) / 2 + offsetX, dy, nw, nh);
        }
        ctx.restore();
      }
    }
    async setNiche(n) {
      this.niche = n || 'EDUKASI';
      await this._loadBaseTemplate(BG_MAP[this.niche]);
    }

    applyNichePreset(n) {
      this.setNiche(n);
      return { defaultPosY: 0, defaultScale: 1, defaultDeskCut: 0.62 };
    }

    setHostStyle(s) { this.hostStyle = s; }
    setRig(o) { Object.assign(this.rig, o); }
    setTransform(o) { Object.assign(this.rig, o); }
    setMirror(m) {
      this.rig.mirrorX = Boolean(m);
      this.rig.yawAngle = this.rig.mirrorX ? -1 : 1;
    }
    setWearable() {}
    setActiveProduct() {}
    bindAudioElement() {}
    setBackground(u) { if (u) this.uploadCustomBackground(u); }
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
      await this._loadBaseTemplate(u);
      return { ok: true, hideFurniture: true };
    }
  }

  global.AvatarStudio = new HostStudioPlayer();
})(window);
