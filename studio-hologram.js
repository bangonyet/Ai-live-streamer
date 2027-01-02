(() => {
  const STYLE_ID = 'studioHologramStyles';
  const LAYER_ID = 'studioHologramBackdrop';
  const VIDEO_SRC = '/USaMa.mp4';
  const SVG = `
    <svg class="studio-hologram-figure" viewBox="0 0 400 800" role="presentation" aria-hidden="true">
      <defs>
        <linearGradient id="studioHoloLine" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#a5f3fc"/>
          <stop offset=".48" stop-color="#22d3ee"/>
          <stop offset="1" stop-color="#0891b2"/>
        </linearGradient>
        <radialGradient id="studioHoloCore">
          <stop stop-color="#67e8f9" stop-opacity=".2"/>
          <stop offset="1" stop-color="#0891b2" stop-opacity=".015"/>
        </radialGradient>
        <filter id="studioHoloGlow" x="-60%" y="-40%" width="220%" height="190%">
          <feGaussianBlur stdDeviation="3" result="blur"/>
          <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
        </filter>
        <pattern id="studioHoloScan" width="4" height="7" patternUnits="userSpaceOnUse">
          <path d="M0 0H4" stroke="#a5f3fc" stroke-opacity=".48" stroke-width="1"/>
        </pattern>
        <clipPath id="studioHoloBody">
          <ellipse cx="200" cy="127" rx="50" ry="62"/>
          <path d="M151 220 Q200 198 249 220 L272 397 Q245 430 200 432 Q155 430 128 397Z"/>
          <path d="M151 229 C125 232 113 247 103 279 L75 376 M249 229 C275 232 287 247 297 279 L325 376"
                fill="none" stroke="white" stroke-width="34" stroke-linecap="round"/>
          <path d="M174 423 L161 574 L151 730 M226 423 L239 574 L249 730"
                fill="none" stroke="white" stroke-width="42" stroke-linecap="round"/>
        </clipPath>
      </defs>
      <g class="studio-holo-idle" filter="url(#studioHoloGlow)">
        <ellipse cx="200" cy="390" rx="138" ry="310" fill="url(#studioHoloCore)"/>
        <g fill="rgba(8,145,178,.08)" stroke="url(#studioHoloLine)" stroke-width="3">
          <ellipse cx="200" cy="127" rx="50" ry="62"/>
          <path d="M151 220 Q200 198 249 220 L272 397 Q245 430 200 432 Q155 430 128 397Z"/>
          <path d="M151 229 C125 232 113 247 103 279 L75 376 M249 229 C275 232 287 247 297 279 L325 376"
                fill="none" stroke-linecap="round"/>
          <path d="M75 376 L70 394 M325 376 L330 394 M174 423 L161 574 L151 730 M226 423 L239 574 L249 730"
                fill="none" stroke-linecap="round"/>
          <path d="M151 730 Q139 743 129 752 L180 752 L185 739 M249 730 Q261 743 271 752 L220 752 L215 739"
                stroke-linejoin="round"/>
        </g>
        <g fill="none" stroke="#a5f3fc" stroke-width="2" opacity=".88">
          <path d="M158 116 Q177 108 191 116 M209 116 Q223 108 242 116"/>
          <path d="M176 154 Q200 163 224 154" opacity=".65"/>
          <path d="M160 248 Q200 271 240 248 M153 284 Q200 302 247 284 M148 330 Q200 348 252 330"/>
          <path d="M200 225V402 M132 373 Q200 391 268 373"/>
          <path d="M116 260L88 354 M284 260L312 354 M169 455L160 560 M231 455L240 560"/>
          <path d="M148 574L137 699 M252 574L263 699"/>
        </g>
        <g fill="#cffafe" stroke="#22d3ee" stroke-width="2">
          <circle cx="200" cy="207" r="6"/><circle cx="151" cy="229" r="5"/>
          <circle cx="249" cy="229" r="5"/><circle cx="103" cy="279" r="5"/>
          <circle cx="297" cy="279" r="5"/><circle cx="75" cy="376" r="5"/>
          <circle cx="325" cy="376" r="5"/><circle cx="161" cy="574" r="5"/>
          <circle cx="239" cy="574" r="5"/><circle cx="151" cy="730" r="5"/>
          <circle cx="249" cy="730" r="5"/>
        </g>
        <rect class="studio-holo-mouth" x="188" y="139" width="24" height="3" rx="2" fill="#cffafe"/>
        <g class="studio-holo-scan" clip-path="url(#studioHoloBody)">
          <rect x="65" y="60" width="270" height="700" fill="url(#studioHoloScan)"/>
        </g>
        <g class="studio-holo-rings" fill="none" stroke="#67e8f9">
          <ellipse cx="200" cy="765" rx="91" ry="17" stroke-width="3" opacity=".8"/>
          <ellipse cx="200" cy="765" rx="62" ry="10" stroke-width="2" opacity=".5"/>
          <path d="M110 765H290" stroke-width="1" opacity=".5"/>
        </g>
      </g>
    </svg>`;

  function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      #${LAYER_ID}{position:absolute;inset:0;z-index:2;display:grid;place-items:center;overflow:hidden;pointer-events:none;mix-blend-mode:screen;mask-image:linear-gradient(180deg,transparent 0%,#000 5%,#000 94%,transparent 100%);-webkit-mask-image:linear-gradient(180deg,transparent 0%,#000 5%,#000 94%,transparent 100%)}
      #${LAYER_ID} .studio-hologram-figure{display:block;width:min(78%,540px);height:89%;overflow:visible;filter:drop-shadow(0 0 12px rgba(34,211,238,.4));animation:studio-holo-float 4s ease-in-out infinite}
      #${LAYER_ID} .studio-hologram-video{position:absolute;left:50%;top:50%;width:min(78%,540px);height:89%;transform:translate(-50%,-50%);object-fit:contain;opacity:0;mix-blend-mode:screen;pointer-events:none}
      #${LAYER_ID}.is-live .studio-hologram-video{opacity:1}
      #${LAYER_ID}.is-live .studio-hologram-figure{opacity:.22}
      #${LAYER_ID} .studio-hologram-base-canvas{position:absolute;left:50%;bottom:7%;width:min(78%,430px);height:88px;transform:translateX(-50%);pointer-events:none}
      #${LAYER_ID} .studio-holo-idle{transform-box:fill-box;transform-origin:center;animation:studio-holo-breathe 3.8s ease-in-out infinite}
      #${LAYER_ID} .studio-holo-mouth{transform-box:fill-box;transform-origin:center;animation:studio-holo-mouth-idle 2.8s ease-in-out infinite}
      #${LAYER_ID}.is-speaking .studio-holo-mouth{animation:studio-holo-mouth-talk .18s ease-in-out infinite alternate}
      #${LAYER_ID}.is-speaking .studio-holo-rings{animation:studio-holo-ring-talk .48s ease-in-out infinite alternate}
      #${LAYER_ID}.is-reacting .studio-holo-figure{filter:drop-shadow(0 0 20px rgba(103,232,249,.9));animation:studio-holo-react .45s ease-in-out 2}
      @keyframes studio-holo-float{0%,100%{transform:translateY(0)}50%{transform:translateY(-8px)}}
      @keyframes studio-holo-breathe{0%,100%{opacity:.82;transform:scaleX(.99)}50%{opacity:1;transform:scaleX(1.015)}}
      @keyframes studio-holo-mouth-idle{0%,88%,100%{transform:scaleY(.75)}92%{transform:scaleY(1.6)}}
      @keyframes studio-holo-mouth-talk{from{transform:scaleY(.6)}to{transform:scaleY(2.4)}}
      @keyframes studio-holo-ring-talk{from{opacity:.45;transform:scaleX(.92)}to{opacity:1;transform:scaleX(1.08)}}
      @keyframes studio-holo-react{0%,100%{transform:translateY(0)}50%{transform:translateY(-12px)}}
      @media(prefers-reduced-motion:reduce){#${LAYER_ID} *,#${LAYER_ID} *::before{animation-duration:6s!important}}
    `;
    document.head.appendChild(style);
  }

  function init() {
    const frame = document.getElementById('studioFrame');
    if (!frame) return;
    ensureStyles();
    let layer = document.getElementById(LAYER_ID);
    if (!layer) {
      layer = document.createElement('div');
      layer.id = LAYER_ID;
      layer.setAttribute('aria-hidden', 'true');
      layer.innerHTML = SVG;
      frame.insertBefore(layer, frame.firstChild);
    } else if (layer.parentElement !== frame) {
      frame.insertBefore(layer, frame.firstChild);
    }
    if (!layer.querySelector('.studio-hologram-video')) {
      const video = document.createElement('video');
      video.className = 'studio-hologram-video';
      video.src = VIDEO_SRC;
      video.autoplay = true;
      video.loop = true;
      video.muted = true;
      video.playsInline = true;
      video.preload = 'auto';
      video.setAttribute('playsinline', '');
      video.setAttribute('webkit-playsinline', '');
      layer.insertBefore(video, layer.firstChild);
    }
    if (!layer.querySelector('.studio-hologram-base-canvas')) {
      const canvas = document.createElement('canvas');
      canvas.className = 'studio-hologram-base-canvas';
      canvas.setAttribute('aria-hidden', 'true');
      layer.appendChild(canvas);
    }
  }

  function setLive(isLive) {
    init();
    const layer = document.getElementById(LAYER_ID);
    const video = layer && layer.querySelector('.studio-hologram-video');
    if (!layer || !video) return;
    layer.classList.toggle('is-live', Boolean(isLive));
    if (isLive) {
      video.play().catch((error) => console.error('Gagal memutar hologram studio:', error));
    } else {
      video.pause();
    }
  }

  function drawAudioVisualizer(frequencies, level) {
    const canvas = document.querySelector(`#${LAYER_ID} .studio-hologram-base-canvas`);
    if (!canvas) return;
    const bounds = canvas.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const ratio = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(bounds.width * ratio));
    const height = Math.max(1, Math.round(bounds.height * ratio));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const context = canvas.getContext('2d');
    if (!context) return;
    context.clearRect(0, 0, width, height);
    context.save();
    context.scale(ratio, ratio);
    const w = bounds.width;
    const h = bounds.height;
    const centerX = w / 2;
    const centerY = h * 0.55;
    const radiusX = w * 0.38;
    const radiusY = h * 0.24;
    const bins = frequencies || [];
    const fallback = Math.max(0, Math.min(1, Number(level) || 0));

    context.shadowBlur = 12;
    context.shadowColor = '#22d3ee';
    context.strokeStyle = 'rgba(34,211,238,.72)';
    context.lineWidth = 2;
    context.beginPath();
    context.ellipse(centerX, centerY, radiusX, radiusY, 0, 0, Math.PI * 2);
    context.stroke();
    context.shadowBlur = 0;
    context.strokeStyle = 'rgba(103,232,249,.3)';
    context.lineWidth = 1;
    context.beginPath();
    context.ellipse(centerX, centerY + 5, radiusX * 0.73, radiusY * 0.7, 0, 0, Math.PI * 2);
    context.stroke();

    const count = 64;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      const sample = bins.length ? bins[Math.floor(i * bins.length / count)] / 255 : 0;
      const energy = Math.max(sample, fallback * (0.25 + 0.75 * Math.abs(Math.sin(angle * 2))));
      const barHeight = 3 + energy * 25;
      const x = centerX + Math.cos(angle) * radiusX;
      const y = centerY + Math.sin(angle) * radiusY;
      const outerX = centerX + Math.cos(angle) * (radiusX + barHeight);
      const outerY = centerY + Math.sin(angle) * (radiusY + barHeight * 0.36);
      context.strokeStyle = `rgba(103,232,249,${0.38 + energy * 0.62})`;
      context.lineWidth = 1.5;
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(outerX, outerY);
      context.stroke();
    }
    context.restore();
  }

  function setSpeaking(isSpeaking) {
    let layer = document.getElementById(LAYER_ID);
    if (!layer) {
      init();
      layer = document.getElementById(LAYER_ID);
    }
    if (layer) layer.classList.toggle('is-speaking', Boolean(isSpeaking));
  }

  function react() {
    init();
    const layer = document.getElementById(LAYER_ID);
    if (!layer) return;
    layer.classList.remove('is-reacting');
    void layer.offsetWidth;
    layer.classList.add('is-reacting');
    setTimeout(() => layer.classList.remove('is-reacting'), 1100);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }

  window.StudioHologram = { init, setSpeaking, setLive, drawAudioVisualizer, react };
})();
