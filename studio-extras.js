window.StudioDecor = (() => {
  let ctx = null, gain = null, timer = null, curKey = 'none', vol = 0.65;
  const presets = {
    lofi: { notes: [261.6, 329.6, 392.0, 493.9], type: 'sine', ms: 1300 },
    piano: { notes: [293.7, 349.2, 440.0, 523.3], type: 'triangle', ms: 1100 },
    ambient: { notes: [196.0, 246.9, 293.7, 392.0], type: 'sine', ms: 1800 },
    zen: { notes: [528.0, 660.0, 792.0], type: 'sine', ms: 2400 },
    acoustic: { notes: [220.0, 277.2, 329.6, 440.0], type: 'triangle', ms: 950 }
  };

  function ensureAudio() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    if (!ctx) {
      ctx = new AC();
      gain = ctx.createGain();
      gain.gain.value = vol * 0.12;
      gain.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return true;
  }

  function playNote(freq, waveType, durSec) {
    if (!ctx || !gain) return;
    const osc = ctx.createOscillator();
    const nGain = ctx.createGain();
    osc.type = waveType;
    osc.frequency.value = freq;
    const now = ctx.currentTime;
    nGain.gain.setValueAtTime(0.001, now);
    nGain.gain.exponentialRampToValueAtTime(0.5, now + 0.08);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + durSec);
    osc.connect(nGain);
    nGain.connect(gain);
    osc.start(now);
    osc.stop(now + durSec + 0.05);
  }
  function stopEduInstrument() {
    curKey = 'none';
    if (timer) { clearInterval(timer); timer = null; }
  }

  function playEduInstrument(key) {
    stopEduInstrument();
    if (!key || key === 'none' || !presets[key]) return;
    if (!ensureAudio()) return;
    curKey = key;
    const cfg = presets[key];
    let idx = 0;
    const tick = () => {
      if (curKey !== key) return;
      playNote(cfg.notes[idx % cfg.notes.length], cfg.type, cfg.ms / 1000);
      idx++;
    };
    tick();
    timer = setInterval(tick, cfg.ms);
  }

  function setEduVolume(v) {
    vol = Math.max(0, Math.min(1, Number(v) || 0));
    if (gain && ctx) gain.gain.setTargetAtTime(vol * 0.12, ctx.currentTime, 0.08);
  }

  return { playEduInstrument, stopEduInstrument, setEduVolume };
})();

window.KaraokeLrc = (() => {
  let cues = [], syncTimer = null, lastIdx = -1;

  function isYoutubeLink(txt) {
    const s = String(txt || '').toLowerCase();
    return s.indexOf('youtu.be/') !== -1 || s.indexOf('youtube.com/') !== -1;
  }
  function setMiniText(txt) {
    const el = document.getElementById('karaokeLyricScroll');
    if (el) el.innerText = String(txt || '');
  }

  function parseLrc(raw) {
    const lines = String(raw || '').split('\n');
    const out = [];
    const tagRe = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      const times = [];
      let m;
      tagRe.lastIndex = 0;
      while ((m = tagRe.exec(line)) !== null) {
        const ms = m[3] ? Number(m[3].padEnd(3, '0')) / 1000 : 0;
        times.push(Number(m[1]) * 60 + Number(m[2]) + ms);
      }
      const txt = line.replace(/\[\d{1,2}:\d{2}(?:\.\d{1,3})?\]/g, '').trim();
      if (times.length && txt) {
        times.forEach((t) => out.push({ time: t, text: txt }));
      }
    }
    out.sort((a, b) => a.time - b.time);
    return out;
  }

  function applyLyricsInput() {
    const box = document.getElementById('karaokeLyricsIn');
    const warn = document.getElementById('karaokeInputWarn');
    const raw = String((box && box.value) || '').trim();
    if (isYoutubeLink(raw)) {
      cues = [];
      lastIdx = -1;
      if (warn) {
        warn.style.display = 'block';
        warn.innerText = '⚠️ Link YouTube! Tempel di Tab 3 Audio, bukan di lirik.';
      }
      setMiniText('♪ Tempel lirik lagu karaoke di Tab 2 Materi... ♪');
      return;
    }
    if (warn) {
      warn.style.display = 'none';
      warn.innerText = '';
    }
    cues = parseLrc(raw);
    lastIdx = -1;
    if (cues.length > 0) {
      setMiniText('🎤 ' + cues[0].text);
    } else if (raw) {
      setMiniText('♪ ' + raw.replace(/\n+/g, '   •   ') + ' ♪');
    } else {
      setMiniText('♪ Masukkan lirik lagu karaoke di Tab 2 Materi... ♪');
    }
  }

  async function searchLrclib(query) {
    const q = String(query || '').trim();
    const st = document.getElementById('lrcSearchStatus');
    if (!q) return;
    if (isYoutubeLink(q)) {
      if (st) {
        st.style.color = '#fbbf24';
        st.innerText = '⚠️ Ini link YouTube! Ketik judul lagu / nama penyanyi.';
      }
      return;
    }
    if (st) {
      st.style.color = '#38bdf8';
      st.innerText = '⏳ Mencari lirik di LRCLIB...';
    }
    const api = 'https://' + 'lrclib' + '.net/api/search?q=';
    try {
      const r = await fetch(api + encodeURIComponent(q));
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const list = await r.json();
      const hit = Array.isArray(list) ? (list.find((x) => x.syncedLyrics) || list[0]) : null;
      const box = document.getElementById('karaokeLyricsIn');
      if (hit && (hit.syncedLyrics || hit.plainLyrics)) {
        if (box) box.value = hit.syncedLyrics || hit.plainLyrics;
        applyLyricsInput();
        if (st) {
          st.style.color = '#34d399';
          st.innerText = hit.syncedLyrics ? '✅ Lirik sinkron ditemukan!' : '✅ Lirik teks ditemukan (tanpa timer).';
        }
      } else if (st) {
        st.style.color = '#fbbf24';
        st.innerText = '⚠️ Lirik tidak ditemukan. Coba edit judul / tempel manual.';
      }
    } catch (e) {
      if (st) {
        st.style.color = '#f87171';
        st.innerText = '❌ Gagal mengambil lirik LRCLIB.';
      }
    }
  }

  function loadLrcFile(inp) {
    if (!inp.files || !inp.files[0]) return;
    const r = new FileReader();
    r.onload = () => {
      const box = document.getElementById('karaokeLyricsIn');
      if (box) box.value = String(r.result || '');
      applyLyricsInput();
    };
    r.readAsText(inp.files[0]);
  }

    function resetAll() {
    stopSync();
    cues = [];
    lastIdx = -1;
    const box = document.getElementById('karaokeLyricsIn');
    if (box) box.value = '';
    const st = document.getElementById('lrcSearchStatus');
    if (st) st.innerText = '';
    setMiniText('♪ Siap memutar lagu dari tombol Host... ♪');
  }

    function singLyricLine(lineTxt) {
    if (!window.aiSingMode || !lineTxt || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(lineTxt);
    u.lang = 'id-ID';
    u.volume = window.mixerState ? window.mixerState.hostVol : 1.0;
    const vs = window.speechSynthesis.getVoices();
    const idVs = vs.filter(v => v.lang.toLowerCase().includes('id'));
    if (window.data && window.data.voice === 'male') {
      u.voice = idVs.find(v => /male|pria|ardi|osman/i.test(v.name)) || idVs[0] || null;
      u.pitch = 0.78;
      u.rate = 0.92;
    } else {
      u.voice = idVs.find(v => /female|wanita|gadis|damayanti/i.test(v.name)) || idVs[0] || null;
      u.pitch = 1.28;
      u.rate = 0.95;
    }
    window.speechSynthesis.speak(u);
  }

  function startSync(getPlayerFn) {
    stopSync();
    lastIdx = -1;
    syncTimer = setInterval(() => {
      if (!cues.length) return;
      const p = typeof getPlayerFn === 'function' ? getPlayerFn() : null;
      if (!p || typeof p.getCurrentTime !== 'function') return;
      const t = Number(p.getCurrentTime() || 0);
      let idx = -1;
      for (let i = 0; i < cues.length; i++) {
        if (cues[i].time <= t + 0.25) idx = i;
        else break;
      }
      if (idx !== -1 && idx !== lastIdx) {
        lastIdx = idx;
        setMiniText('🎤 ' + cues[idx].text);
        singLyricLine(cues[idx].text);
      }
    }, 200);
  }

  function stopSync() {
    if (syncTimer) { clearInterval(syncTimer); syncTimer = null; }
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  }


  return { applyLyricsInput, searchLrclib, loadLrcFile, startSync, stopSync, resetAll };
})();


window.HostMusicOverlay = (() => {
 
function cleanSongTitle(raw) {
    return String(raw || '')
      .replace(/\(.*?\)|\[.*?\]|\|.*$/g, '')
      .replace(/\b(official|music|video|lyric|lyrics|lirik|karaoke|hd|4k|audio)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
}
  function ensureModal() {
    if (document.getElementById('hostMusicModal')) return;
    const wrap = document.createElement('div');
    wrap.id = 'hostMusicModal';
    wrap.style.cssText = 'display:none;position:fixed;inset:0;z-index:9999;' +
      'background:rgba(2,6,23,0.88);padding:16px;overflow-y:auto;';
    const box = document.createElement('div');
    box.style.cssText = 'max-width:460px;margin:20px auto;background:#0f172a;' +
      'border:1.5px solid #e879f9;border-radius:14px;padding:14px;color:#fff;';
    box.innerHTML = '<div style="display:flex;justify-content:space-between;' +
      'align-items:center;margin-bottom:10px;"><b style="color:#f0abfc;font-size:13px;">' +
      '🎧 Pencarian Musik Host (Privat)</b><button type="button" id="btnCloseHostMusic" ' +
      'style="background:#1e293b;border:1px solid #475569;color:#fff;border-radius:6px;' +
      'padding:4px 10px;cursor:pointer;font-size:12px;">✕ Tutup</button></div>' +
      '<div style="display:flex;gap:6px;margin-bottom:8px;"><input type="text" ' +
      'id="hostMusicQuery" placeholder="Cari judul lagu / karaoke..." ' +
      'style="flex:1;text-align:left;padding:9px;margin:0;font-size:12px;">' +
      '<button type="button" id="btnSearchHostMusic" style="padding:0 14px;' +
      'border-radius:8px;border:none;background:#c026d3;color:#fff;font-weight:bold;' +
      'font-size:12px;cursor:pointer;">Cari</button></div>' +
      '<div id="hostMusicStatus" style="font-size:11px;color:#94a3b8;margin-bottom:8px;">' +
      'Hanya terlihat oleh Host (aman dari layar Live).</div>' +
      '<div id="hostMusicResults" style="display:flex;flex-direction:column;gap:8px;"></div>';
    wrap.appendChild(box);
    document.body.appendChild(wrap);
    document.getElementById('btnCloseHostMusic').onclick = close;
    document.getElementById('btnSearchHostMusic').onclick = search;
    const qIn = document.getElementById('hostMusicQuery');
    if (qIn) {
      qIn.onkeydown = (e) => {
        if (e.key === 'Enter') search();
      };
    }
  }

  function open() {
    ensureModal();
    document.getElementById('hostMusicModal').style.display = 'block';
  }

  function close() {
    const m = document.getElementById('hostMusicModal');
    if (m) m.style.display = 'none';
  }
  function setStatus(msg, col) {
    const st = document.getElementById('hostMusicStatus');
    if (st) { st.style.color = col || '#94a3b8'; st.innerText = msg; }
  }

    function selectTrack(it) {
    setStatus('🎵 Memutar: ' + it.title, '#34d399');
    const mini = document.getElementById('studioKaraokeMini');
    if (mini) mini.style.display = 'block';
    if (window.KaraokeLrc) {
      window.KaraokeLrc.resetAll();
      const scr = document.getElementById('karaokeLyricScroll');
      if (scr) scr.innerText = '🎵 ' + it.title;
    }
    if (typeof window.playHostMusicTrack === 'function') {
      window.playHostMusicTrack(it.videoId, it.title);
    }
    const q = cleanSongTitle(it.title) || it.title;
    if (window.KaraokeLrc) window.KaraokeLrc.searchLrclib(q);
    close();
  }


  async function search() {
    const q = (document.getElementById('hostMusicQuery')?.value || '').trim();
    if (!q) return;
    setStatus('⏳ Mencari lagu di YouTube...', '#38bdf8');
    try {
      const r = await fetch('/api/ytsearch?q=' + encodeURIComponent(q));
      const d = await r.json();
      if (!r.ok || !d.results || !d.results.length) {
        return setStatus(d.error || 'Tidak ada hasil.', '#fbbf24');
      }
      setStatus('✅ Pilih lagu untuk diputar:', '#34d399');
      renderResults(d.results);
    } catch (e) {
      setStatus('❌ Gagal mencari lagu.', '#f87171');
    }
  }
  function renderResults(items) {
    const box = document.getElementById('hostMusicResults');
    if (!box) return;
    box.innerHTML = '';
    items.forEach((it) => {
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;gap:8px;align-items:center;padding:8px;' +
        'border-radius:8px;background:rgba(30,41,59,0.85);border:1px solid #334155;';
      const img = document.createElement('img');
      img.src = it.thumbnail;
      img.style.cssText = 'width:56px;height:42px;object-fit:cover;border-radius:6px;';
      const info = document.createElement('div');
      info.style.cssText = 'flex:1;min-width:0;text-align:left;';
      info.innerHTML = '<div style="font-size:11.5px;font-weight:bold;color:#fff;' +
        'white-space:nowrap;overflow:hidden;text-overflow:ellipsis;"></div>' +
        '<div style="font-size:10px;color:#94a3b8;"></div>';
      info.children[0].innerText = it.title;
      info.children[1].innerText = it.channel + ' • ' + it.duration;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.innerText = '▶ Putar';
      btn.style.cssText = 'padding:6px 10px;border-radius:6px;border:none;' +
        'background:#10b981;color:#064e3b;font-weight:bold;font-size:11px;cursor:pointer;';
      btn.onclick = () => selectTrack(it);
      row.append(img, info, btn);
      box.appendChild(row);
    });
  }

  return { open, close, setStatus };
})();


function cleanMusicQuery(raw) {
  return String(raw || '')
    .replace(/\(.*?\)|\[.*?\]|\|.*$/g, '')
    .replace(/\b(karaoke|lirik|lyrics|official|music|video|audio|hd|4k|minus\s*one|no\s*vocal)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

window.searchOrPlayMusic = async function () {
  const inp = document.getElementById('ytMusicUrl');
  const q = String((inp && inp.value) || '').trim();
  const st = document.getElementById('ytMusicStatus');
  const box = document.getElementById('inlineMusicResults');
  if (!q) return;
  if (st) { st.style.color = '#38bdf8'; st.innerText = '⏳ Mencari "' + q + '"...'; }
  try {
    const r = await fetch('/api/ytsearch?q=' + encodeURIComponent(q));
    const d = await r.json();
    if (!r.ok || !d.results || !d.results.length) {
      if (st) { st.style.color = '#fbbf24'; st.innerText = d.error || 'Lagu tidak ditemukan.'; }
      return;
    }
    if (st) { st.style.color = '#34d399'; st.innerText = '✅ Pilih lagu contoh:'; }
    if (!box) return;
    box.innerHTML = '';
    d.results.slice(0, 5).forEach((it) => {
      const row = document.createElement('div');
      row.style.cssText = 'display:flex;gap:8px;align-items:center;padding:6px;border-radius:8px;background:rgba(30,41,59,0.9);border:1px solid #334155;';
      const img = document.createElement('img');
      img.src = it.thumbnail;
      img.style.cssText = 'width:46px;height:34px;object-fit:cover;border-radius:5px;flex-shrink:0;';
      const info = document.createElement('div');
      info.style.cssText = 'flex:1;min-width:0;text-align:left;';
      info.innerHTML = '<div style="font-size:11px;font-weight:bold;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;"></div><div style="font-size:9.5px;color:#94a3b8;"></div>';
      info.children[0].innerText = it.title;
      info.children[1].innerText = it.channel + ' • ' + it.duration;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.innerText = '▶ Putar';
      btn.style.cssText = 'padding:5px 9px;border-radius:6px;border:none;background:#10b981;color:#064e3b;font-weight:bold;font-size:10.5px;cursor:pointer;';
      btn.onclick = () => {
        if (window.KaraokeLrc) window.KaraokeLrc.resetAll();
        if (typeof window.playHostMusicTrack === 'function') window.playHostMusicTrack(it.videoId, it.title);
        if (window.KaraokeLrc) window.KaraokeLrc.searchLrclib(cleanMusicQuery(it.title) || q);
        box.innerHTML = '';
      };
      row.append(img, info, btn);
      box.appendChild(row);
    });
  } catch (e) {
    if (st) { st.style.color = '#f87171'; st.innerText = '❌ Gagal mencari lagu.'; }
  }
};

window.aiSingMode = true;
window.KaraokeQueue = (() => {
  let list = [], curIdx = -1;

  function toggleSingMode(btn) {
    window.aiSingMode = !window.aiSingMode;
    if (!window.aiSingMode && 'speechSynthesis' in window) window.speechSynthesis.cancel();
    if (btn) {
      btn.innerText = window.aiSingMode ? '🎤 Host Nyanyi AI: ON' : '🔇 Host Nyanyi AI: OFF';
      btn.style.background = window.aiSingMode ? '#059669' : '#334155';
      btn.style.color = window.aiSingMode ? '#fff' : '#cbd5e1';
    }
  }

  function extractSongName(rawMsg) {
    return String(rawMsg || '')
      .replace(/^(req|request|lagu|nyanyi|putar|minta|tolong|kak|min)\b[\s.:,-]*/gi, '')
      .replace(/\b(dong|ya|min|kak|pls|please)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  async function addFromComment(user, rawMsg) {
    const song = extractSongName(rawMsg);
    if (!song) return;
    const qBox = document.getElementById('karaokeQueueBox');
    if (qBox) qBox.style.display = 'block';
    const item = { user, query: song, title: '⏳ Mencari: ' + song + '...', videoId: null };
    list.push(item);
    render();
    try {
      const r = await fetch('/api/ytsearch?q=' + encodeURIComponent(song + ' karaoke'));
      const d = await r.json();
      if (r.ok && d.results && d.results.length) {
        item.videoId = d.results[0].videoId;
        item.title = d.results[0].title;
      } else {
        item.title = '❌ Tidak ditemukan: ' + song;
      }
    } catch (e) {
      item.title = '❌ Gagal mencari: ' + song;
    }
    render();
    if (curIdx === -1 && item.videoId) playAt(list.indexOf(item));
  }
  function playAt(idx) {
    const it = list[idx];
    if (!it || !it.videoId) return;
    curIdx = idx;
    render();
    if (window.KaraokeLrc) {
      window.KaraokeLrc.resetAll();
      const scr = document.getElementById('karaokeLyricScroll');
      if (scr) scr.innerText = '🎵 ' + it.title;
    }
    if (typeof window.playHostMusicTrack === 'function') {
      window.playHostMusicTrack(it.videoId, it.title);
    }
    const q = cleanMusicQuery(it.title) || it.query;
    if (window.KaraokeLrc) window.KaraokeLrc.searchLrclib(q);
  }

  function playNext() {
    for (let i = curIdx + 1; i < list.length; i++) {
      if (list[i] && list[i].videoId) { playAt(i); return; }
    }
    curIdx = -1;
    render();
  }

  function removeAt(idx) {
    list.splice(idx, 1);
    if (idx === curIdx) { curIdx = -1; playNext(); }
    else if (idx < curIdx) curIdx--;
    render();
  }

  function render() {
    const box = document.getElementById('karaokeQueueList');
    if (!box) return;
    if (!list.length) { box.innerHTML = '<div style="color:#94a3b8;">Belum ada antrean lagu</div>'; return; }
    box.innerHTML = list.map((it, i) => {
      const act = i === curIdx;
      const bg = act ? 'rgba(16,185,129,0.2)' : 'rgba(15,23,42,0.85)';
      const bd = act ? '#10b981' : '#334155';
      const btnPlay = it.videoId ? '<button type="button" onclick="KaraokeQueue.playAt(' + i + ')" style="padding:3px 7px;border:none;border-radius:4px;background:#10b981;color:#064e3b;font-weight:bold;font-size:10px;cursor:pointer;">▶</button>' : '';
      return '<div style="display:flex;align-items:center;gap:6px;padding:5px 7px;border-radius:6px;background:' + bg + ';border:1px solid ' + bd + ';"><div style="flex:1;min-width:0;"><div style="font-size:10.5px;font-weight:bold;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + (i + 1) + '. ' + it.title + '</div><div style="font-size:9.5px;color:#94a3b8;">Req: ' + it.user + (act ? ' • 🔊 Diputar' : '') + '</div></div>' + btnPlay + '<button type="button" onclick="KaraokeQueue.removeAt(' + i + ')" style="padding:3px 6px;border:none;border-radius:4px;background:#ef4444;color:#fff;font-size:10px;cursor:pointer;">✕</button></div>';
    }).join('');
  }

  return { toggleSingMode, addFromComment, playAt, playNext, removeAt };
})();
