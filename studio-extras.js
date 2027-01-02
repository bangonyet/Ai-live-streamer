function escapeStudioHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[char]);
}

async function fetchYtSearch(query) {
  const response = await fetch('/api/ytsearch?' + new URLSearchParams({ q: query }));
  let data;
  try {
    data = await response.json();
  } catch (error) {
    throw new Error('Respons pencarian tidak valid.');
  }
  if (!response.ok) {
    const error = new Error(typeof data?.error === 'string' ? data.error : 'Pencarian gagal (HTTP ' + response.status + ').');
    error.status = response.status;
    throw error;
  }
  if (!Array.isArray(data?.results)) throw new Error('Format hasil pencarian tidak valid.');
  return data.results.filter((item) =>
    item && typeof item.videoId === 'string' && typeof item.title === 'string'
  );
}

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
  let cues = [], syncTimer = null, lastIdx = -1, searchGeneration = 0;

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
    searchGeneration++;
    const box = document.getElementById('karaokeLyricsIn');
    const warn = document.getElementById('karaokeInputWarn');
    const raw = String((box && box.value) || '').trim();
    if (isYoutubeLink(raw)) {
      cues = [];
      lastIdx = -1;
      if (warn) {
        warn.style.display = 'block';
        warn.innerText = '⚠️ Ini link YouTube! Gunakan kolom pencarian Musik YouTube di atas, bukan di kotak lirik.';
      }
      setMiniText('♪ Masukkan lirik lagu karaoke di Menu LIVE... ♪');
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
      setMiniText('♪ Masukkan lirik lagu karaoke di Menu LIVE... ♪');
    }
  }

  async function searchLrclib(query) {
    const q = String(query || '').trim();
    const st = document.getElementById('lrcSearchStatus');
    if (!q) return;
    const generation = ++searchGeneration;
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
      if (generation !== searchGeneration) return;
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
      if (generation !== searchGeneration) return;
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
    searchGeneration++;
    stopSync();
    cues = [];
    lastIdx = -1;
    const box = document.getElementById('karaokeLyricsIn');
    if (box) box.value = '';
    const st = document.getElementById('lrcSearchStatus');
    if (st) st.innerText = '';
    setMiniText('♪ Siap memutar lagu dari tombol Host... ♪');
  }

  function startSync(getPlayerFn) {
    stopSync();
    lastIdx = -1;
    syncTimer = setInterval(() => {
      if (!cues.length) return;
      const p = typeof getPlayerFn === 'function' ? getPlayerFn() : null;
      if (!p || typeof p.getCurrentTime !== 'function') return;
      if (typeof p.getPlayerState === 'function' && p.getPlayerState() !== 1) return;
      const t = Number(p.getCurrentTime() || 0);
      let idx = -1;
      for (let i = 0; i < cues.length; i++) {
        if (cues[i].time <= t + 0.25) idx = i;
        else break;
      }
      if (idx !== -1 && idx !== lastIdx) {
        lastIdx = idx;
        setMiniText('🎤 ' + cues[idx].text);
      }
    }, 200);
  }


  function stopSync() {
    if (syncTimer) { clearInterval(syncTimer); syncTimer = null; }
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
    wrap.style.cssText = 'display:none;position:fixed;inset:0;z-index:10006;' +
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
      '<div id="hostMusicResults" style="display:flex;flex-direction:column;gap:8px;"></div>' +
      '<div style="margin-top:10px;padding-top:8px;border-top:1px dashed #475569;">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px;">' +
      '<b style="font-size:11px;color:#f0abfc;">🎶 Antrean Lagu</b>' +
      '<button type="button" onclick="KaraokeQueue.next()" style="padding:4px 8px;border:0;border-radius:5px;background:#7e22ce;color:#fff;font-size:10px;font-weight:bold;cursor:pointer;">⏭️ Next</button>' +
      '</div><div id="hostMusicQueueList" style="display:flex;flex-direction:column;gap:4px;max-height:150px;overflow-y:auto;"></div></div>';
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
    if (window.KaraokeQueue) window.KaraokeQueue.render();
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
    const isHiburan = window.data && window.data.niche === 'HIBURAN';
    const mini = document.getElementById('studioKaraokeMini');
    if (mini) mini.style.display = isHiburan ? 'block' : 'none';
    if (window.KaraokeQueue) window.KaraokeQueue.playTrack(it);
    else if (typeof window.playHostMusicTrack === 'function') {
      window.playHostMusicTrack(it.videoId, it.title);
    }
    if (isHiburan && window.KaraokeLrc && !window.KaraokeQueue) {
      window.KaraokeLrc.searchLrclib(cleanSongTitle(it.title) || it.title);
    }
    close();
  }

  async function search() {
    const q = (document.getElementById('hostMusicQuery')?.value || '').trim();
    if (!q) return;
    setStatus('⏳ Mencari lagu di YouTube...', '#38bdf8');
    try {
      const results = await fetchYtSearch(q);
      if (!results.length) return setStatus('Tidak ada hasil.', '#fbbf24');
      setStatus('✅ Pilih lagu untuk diputar:', '#34d399');
      renderResults(results);
    } catch (e) {
      setStatus((e.status === 404 ? '⚠️ ' : '❌ ') + (e.message || 'Gagal mencari lagu.'),
        e.status === 404 ? '#fbbf24' : '#f87171');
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
      const queueBtn = document.createElement('button');
      queueBtn.type = 'button';
      queueBtn.innerText = '➕ Antre';
      queueBtn.style.cssText = 'padding:6px 8px;border-radius:6px;border:1px solid #475569;' +
        'background:#1e293b;color:#e2e8f0;font-weight:bold;font-size:10px;cursor:pointer;';
      queueBtn.onclick = () => {
        if (window.KaraokeQueue) window.KaraokeQueue.enqueueTrack(it);
        setStatus('✅ Ditambahkan ke antrean: ' + it.title, '#34d399');
      };
      row.append(img, info, btn, queueBtn);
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
    const results = await fetchYtSearch(q);
    if (!results.length) {
      if (st) { st.style.color = '#fbbf24'; st.innerText = 'Lagu tidak ditemukan.'; }
      return;
    }
    if (st) { st.style.color = '#34d399'; st.innerText = '✅ Pilih lagu:'; }
    if (!box) return;
    box.innerHTML = '';
    results.slice(0, 5).forEach((it) => {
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
        if (window.KaraokeQueue) window.KaraokeQueue.playTrack(it);
        else if (typeof window.playHostMusicTrack === 'function') window.playHostMusicTrack(it.videoId, it.title);
        if (!window.KaraokeQueue && window.KaraokeLrc) {
          window.KaraokeLrc.resetAll();
          window.KaraokeLrc.searchLrclib(cleanMusicQuery(it.title) || q);
        }
        box.innerHTML = '';
      };
      const queueBtn = document.createElement('button');
      queueBtn.type = 'button';
      queueBtn.innerText = '➕ Antre';
      queueBtn.style.cssText = 'padding:5px 8px;border-radius:6px;border:1px solid #475569;background:#1e293b;color:#e2e8f0;font-weight:bold;font-size:10px;cursor:pointer;';
      queueBtn.onclick = () => {
        if (window.KaraokeQueue) window.KaraokeQueue.enqueueTrack(it);
        if (st) { st.style.color = '#34d399'; st.innerText = '✅ Ditambahkan ke antrean: ' + it.title; }
      };
      row.append(img, info, btn, queueBtn);
      box.appendChild(row);
    });
  } catch (e) {
    if (st) {
      st.style.color = e.status === 404 ? '#fbbf24' : '#f87171';
      st.innerText = (e.status === 404 ? '⚠️ ' : '❌ ') + (e.message || 'Gagal mencari lagu.');
    }
  }
};

window.hostKaraokeMode = false;
window.KaraokeQueue = (() => {
  let list = [], curIdx = -1;
  const QUEUE_STORAGE_KEY = 'AI_LIVE_SONG_QUEUE_V1';

  function persistQueue() {
    try {
      localStorage.setItem(QUEUE_STORAGE_KEY, JSON.stringify({
        items: list,
        currentIndex: curIdx
      }));
    } catch (error) {
      console.error('Gagal menyimpan antrean lagu:', error);
    }
  }

  function updateToggleBtn(btn) {
    const b = btn || document.getElementById('btnHostKaraokeMode');
    if (!b) return;
    b.innerText = window.hostKaraokeMode ? '🎤 Karaoke Host: ON' : '🎵 Versi Asli: ON';
    b.style.background = window.hostKaraokeMode ? '#c026d3' : '#0284c7';
    b.style.color = '#fff';
  }

  async function toggleKaraokeMode(btn) {
    window.hostKaraokeMode = !window.hostKaraokeMode;
    updateToggleBtn(btn);
    if (curIdx >= 0 && list[curIdx]) {
      await fetchTrackForItem(list[curIdx]);
      playAt(curIdx);
    }
  }

  function extractSongName(rawMsg) {
    return String(rawMsg || '')
      .replace(/^!?(request|req|lagu|nyanyi|putar|minta|tolong|kak|min)\b[\s.:,-]*/i, '')
      .replace(/\b(dong|ya|min|kak|pls|please|karaoke)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  async function fetchTrackForItem(item) {
    const suffix = window.hostKaraokeMode ? ' karaoke instrumental' : ' official audio';
    item.title = '⏳ Mencari: ' + item.query + '...';
    item.candidates = [];
    item.candIdx = 0;
    render();
    try {
      const results = await fetchYtSearch(item.query + suffix);
      if (results.length) {
        item.candidates = results;
        item.title = results[0].title;
      } else {
        item.title = '❌ Tidak ditemukan: ' + item.query;
      }
    } catch (e) {
      item.title = e.status === 404 ? '❌ Tidak ditemukan: ' + item.query : '❌ Gagal mencari: ' + item.query;
    }
    render();
    persistQueue();
  }

  async function addFromComment(user, rawMsg) {
    const song = extractSongName(rawMsg);
    if (!song) return;
    const qBox = document.getElementById('karaokeQueueBox');
    if (qBox) qBox.style.display = 'block';
    const item = { user, query: song, title: '', candidates: [], candIdx: 0 };
    list.push(item);
    persistQueue();
    await fetchTrackForItem(item);
    if (curIdx === -1 && item.candidates.length) playAt(list.indexOf(item));
  }

  function makeTrackItem(track, user) {
    return {
      user: user || 'Host',
      query: cleanMusicQuery(track.title) || track.title,
      title: track.title,
      candidates: [track],
      candIdx: 0
    };
  }

  function enqueueTrack(track) {
    if (!track || !track.videoId || !track.title) return;
    const box = document.getElementById('karaokeQueueBox');
    if (box) box.style.display = 'block';
    list.push(makeTrackItem(track));
    render();
    persistQueue();
    if (curIdx === -1) playNext();
  }

  function playTrack(track) {
    if (!track || !track.videoId || !track.title) return;
    const box = document.getElementById('karaokeQueueBox');
    if (box) box.style.display = 'block';
    const item = makeTrackItem(track);
    if (curIdx >= 0) {
      list[curIdx] = item;
      playAt(curIdx);
    } else {
      list.unshift(item);
      playAt(0);
    }
    persistQueue();
  }

  function playAt(idx) {
    const it = list[idx];
    const cand = it && it.candidates ? it.candidates[it.candIdx] : null;
    if (!it || !cand) return;
    curIdx = idx;
    it.title = cand.title;
    render();
    persistQueue();
    if (window.KaraokeLrc) {
      window.KaraokeLrc.resetAll();
      const scr = document.getElementById('karaokeLyricScroll');
      if (scr) scr.innerText = '🎵 ' + it.title;
    }
    if (typeof window.playHostMusicTrack === 'function') {
      window.playHostMusicTrack(cand.videoId, it.title);
    }
    const q = cleanMusicQuery(it.title) || it.query;
    if (window.KaraokeLrc) window.KaraokeLrc.searchLrclib(q);
  }

  function handleTrackError() {
    const it = list[curIdx];
    if (it && it.candidates && it.candIdx + 1 < it.candidates.length) {
      it.candIdx++;
      playAt(curIdx);
      return;
    }
    playNext(true);
  }

  function playNext(stopIfMissing) {
    if (curIdx >= 0) {
      list.splice(curIdx, 1);
      curIdx = -1;
      persistQueue();
    }
    for (let i = 0; i < list.length; i++) {
      if (list[i] && list[i].candidates && list[i].candidates.length) {
        playAt(i);
        return true;
      }
    }
    render();
    persistQueue();
    if (stopIfMissing && typeof window.stopYoutubeMusic === 'function') window.stopYoutubeMusic();
    return false;
  }

  function next() {
    playNext(true);
  }

  function removeAt(idx) {
    if (idx < 0 || idx >= list.length) return;
    const removingCurrent = idx === curIdx;
    list.splice(idx, 1);
    if (removingCurrent) {
      curIdx = -1;
      playNext(true);
    } else if (idx < curIdx) {
      curIdx--;
    }
    render();
    persistQueue();
  }

  function renderQueueList(box) {
    if (!box) return;
    if (!list.length) {
      box.innerHTML = '<div style="font-size:10px;color:#94a3b8;">Belum ada antrean lagu</div>';
      return;
    }
    box.innerHTML = list.map((it, i) => {
      const act = i === curIdx;
      const hasVid = it.candidates && it.candidates.length > 0;
      const bg = act ? 'rgba(16,185,129,0.2)' : 'rgba(15,23,42,0.85)';
      const bd = act ? '#10b981' : '#334155';
      const btnPlay = hasVid ? '<button type="button" aria-label="Putar ' + escapeStudioHtml(it.title) + '" onclick="KaraokeQueue.playAt(' + i + ')" style="padding:3px 7px;border:none;border-radius:4px;background:#10b981;color:#064e3b;font-weight:bold;font-size:10px;cursor:pointer;">▶</button>' : '';
      return '<div style="display:flex;align-items:center;gap:6px;padding:5px 7px;border-radius:6px;background:' + bg + ';border:1px solid ' + bd + ';"><div style="flex:1;min-width:0;"><div style="font-size:10.5px;font-weight:bold;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + (i + 1) + '. ' + escapeStudioHtml(it.title) + '</div><div style="font-size:9.5px;color:#94a3b8;">Req: ' + escapeStudioHtml(it.user) + (act ? ' • 🔊 Sedang diputar' : '') + '</div></div>' + btnPlay + '<button type="button" aria-label="Hapus ' + escapeStudioHtml(it.title) + '" onclick="KaraokeQueue.removeAt(' + i + ')" style="padding:3px 6px;border:none;border-radius:4px;background:#ef4444;color:#fff;font-size:10px;cursor:pointer;">✕</button></div>';
    }).join('');
  }

  function render() {
    ['karaokeQueueList', 'hostMusicQueueList', 'prepMusicQueueList']
      .forEach((id) => renderQueueList(document.getElementById(id)));
  }

  try {
    const saved = JSON.parse(localStorage.getItem(QUEUE_STORAGE_KEY) || '{}');
    if (Array.isArray(saved.items)) {
      list = saved.items.filter((item) => item && typeof item.query === 'string');
      curIdx = Number.isInteger(saved.currentIndex)
        && saved.currentIndex >= 0 && saved.currentIndex < list.length
        ? saved.currentIndex : -1;
      render();
    }
  } catch (error) {
    console.error('Antrean lagu tersimpan tidak valid:', error);
  }

  return {
    toggleKaraokeMode, addFromComment, enqueueTrack, playTrack,
    playAt, playNext, next, handleTrackError, removeAt, render,
    getSnapshot: () => list.map((item) => ({ user: item.user, query: item.query, title: item.title }))
  };
})();

window.SmartLiveResponder = (() => {
  const randomPick = (arr) => arr[Math.floor(Math.random() * arr.length)];

  function replyToComment(user, rawMsg, niche) {
    const u = String(user || 'kak').trim();
    const m = String(rawMsg || '').trim();
    const low = m.toLowerCase();

    if (/ass?alamu'?alaikum|ass?wrwb|slm/i.test(low)) {
      return randomPick([
        'Waalaikumsalam warahmatullahi wabarakatuh ' + u + ', selamat bergabung di live kita ya!',
        'Waalaikumsalam ' + u + ', sehat selalu ya! Selamat menyimak live hari ini.'
      ]);
    }
    if (/apa kabar|gmna kabar|gimana kabar|sehat/i.test(low)) {
      return randomPick([
        'Alhamdulillah kabar baik ' + u + '! Semoga ' + u + ' di sana juga sehat dan lancar rezekinya ya.',
        'Kabar luar biasa baik ' + u + '! Makasih sudah nanya, gimana kabar kamu hari ini?'
      ]);
    }
    if (/^(halo|hai|hello|pagi|siang|sore|malam|permisi|tes|test)\b/i.test(low)) {
      return randomPick([
        'Halo juga ' + u + '! Selamat datang di live kita, jangan lupa tap-tap layarnya ya!',
        'Hai ' + u + ', senang banget kamu mampir! Yuk ramaikan obrolan hari ini.'
      ]);
    }
    if (/makasih|terima kasih|thx|thanks|mantap|keren|bagus|semangat/i.test(low)) {
      return randomPick([
        'Sama-sama ' + u + '! Dukungan kamu bikin kita makin semangat live hari ini.',
        'Makasih banyak apresiasinya ' + u + '! Sehat dan sukses terus buat kamu ya.'
      ]);
    }
    if (niche === 'HIBURAN') {
      return randomPick([
        'Siap ' + u + ', mantap banget! Yuk bantu tap-tap layar biar suasana makin seru!',
        'Betul banget ' + u + '! Yang lain yuk ikutan komen juga biar makin ramai!'
      ]);
    }
    return 'Terima kasih sudah berkomentar ' + u + '! Tetap stay tune di live kita ya.';
  }

  return { replyToComment };
})();

window.LiveAutoCta = (() => {
  let timer = null, active = false, idx = 0;
  const messages = [
    [
      'Yang baru bergabung selamat datang!',
      'Bantu tap-tap layar dulu yuk, pencet tombol share dan posting ulang',
      'supaya makin banyak yang ikut seru-seruan bareng!'
    ].join(' '),
    [
      'Terima kasih yang sudah nonton sampai sekarang!',
      'Jangan lupa bantu tap-tap layarnya ya, share ke teman-teman',
      'dan posting ulang biar live kita makin ramai!'
    ].join(' '),
    [
      'Bantu tap-tap layar dan share ke teman-temannya ya kak,',
      'posting ulang juga biar makin banyak yang ikut menyimak',
      'pembahasan kita hari ini!'
    ].join(' ')
  ];

  function scheduleNext() {
    if (!active) return;
    const delayMs = (8 + Math.random() * 2) * 60 * 1000;
    timer = setTimeout(() => {
      if (!active) return;
      if (window.avConfig && window.avConfig.isSpeaking) {
        setTimeout(() => { if (active) triggerNow(); }, 6000);
        return;
      }
      triggerNow();
    }, delayMs);
  }

  function triggerNow() {
    const isJualan = window.data && window.data.niche === 'JUALAN';
    const jualanCta = [
      'Yang baru bergabung dan mau checkout produk kita,',
      'langsung klik foto profil di pojok kiri atas ya kak,',
      'buka tab Showcase lalu ketik nama produk yang tampil di layar!'
    ].join(' ');
    const text = (isJualan && idx % 2 === 1)
      ? jualanCta
      : messages[idx % messages.length];
    idx++;
    const sub = document.getElementById('studioSubCaption');
    if (sub) sub.innerText = text;
    if (typeof window.speakTextSafe === 'function') {
      window.speakTextSafe(text, () => scheduleNext());
    } else {
      scheduleNext();
    }
  }

  function start() {
    stop();
    active = true;
    scheduleNext();
  }

  function stop() {
    active = false;
    if (timer) { clearTimeout(timer); timer = null; }
  }

  return { start, stop, triggerNow };
})();

window.TikTokLiveBridge = (() => {
  let ws = null, connected = false, q = [], busy = false, manualClose = false;
  const lastLowPriorityEvent = { join: 0, like: 0 };

  function setStatus(txt, col) {
    ['ttBridgeStatus', 's6BridgeInfo'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) { el.style.color = col || '#94a3b8'; el.innerText = txt; }
    });
  }

  function enqueueSpeech(text, subText, priority = false) {
    if (!text) return;
    if (priority) {
      const item = { text, subText: subText || text, priority: true };
      let insertAt = 0;
      while (insertAt < q.length && q[insertAt].priority) insertAt++;
      q.splice(insertAt, 0, item);
      if (q.length > 7) q.pop();
    } else {
      if (q.filter((item) => !item.priority).length >= 4) return;
      q.push({ text, subText: subText || text, priority: false });
    }
    processQueue();
  }

  function processQueue() {
    if (busy || !q.length) return;
    busy = true;
    const item = q.shift();
    const sub = document.getElementById('studioSubCaption');
    if (sub) sub.innerText = item.subText;
    if (window.AvatarStudio) window.AvatarStudio.reactToAudience(item.subText);
    if (typeof window.speakTextSafe === 'function') {
      window.speakTextSafe(item.text, () => {
        busy = false;
        setTimeout(processQueue, 450);
      });
    } else {
      busy = false;
      setTimeout(processQueue, 450);
    }
  }

  function handleGift(data) {
    const u = data.user || 'kak';
    const g = data.giftName || 'gift';
    const cnt = Number(data.repeatCount || 1);
    const giftLabel = cnt > 1 ? cnt + 'x ' + g : g;
    const msg = [
      'MasyaAllah, terima kasih banyak ' + u + ' untuk ' + giftLabel + '!',
      'Semoga rezekinya dilancarkan dan berkah selalu ya!'
    ].join(' ');
    const reaction = '🎁 ' + u + ' mengirim ' + giftLabel;
    if (window.AvatarStudio) window.AvatarStudio.reactToAudience(reaction);
    enqueueSpeech(msg, reaction, true);
  }

  function handleChat(data) {
    const u = String(data.user || '@penonton').trim();
    const m = String(data.comment || '').trim();
    if (!m) return;
    const niche = window.data?.niche || 'EDUKASI';
    const isSongRequest = /^!?(?:request|req|lagu|nyanyi|putar)\b[\s.:,-]*\S+/i.test(m);
    if (window.AvatarStudio) {
      window.AvatarStudio.reactToAudience((isSongRequest ? '🎶 ' : '💬 ') + u + ': ' + m);
    }

    // 1. NICHE HIBURAN: Antrean Request Lagu
    if (niche === 'HIBURAN' && isSongRequest) {
      if (window.KaraokeQueue) window.KaraokeQueue.addFromComment(u, m);
      enqueueSpeech('Siap kak ' + u + ', lagu request-nya sudah masuk antrean ya!', '🎶 ' + u + ': ' + m, true);
      return;
    }

    // 2. NICHE JUALAN: Spill Produk & Etalase
    if (niche === 'JUALAN' && window.NicheJualan) {
      window.NicheJualan.handleComment(u, m);
      return;
    }

    // 3. NICHE EDUKASI: Kotak Q&A Penonton + Jawaban AI
    if (niche === 'EDUKASI' && window.NicheEdukasi) {
      window.NicheEdukasi.handleQna(u, m);
      return;
    }

    // Sapaan / Obrolan Umum
    const reply = window.SmartLiveResponder
      ? window.SmartLiveResponder.replyToComment(u, m, niche)
      : 'Terima kasih sudah komen ' + u + '!';
    enqueueSpeech(reply, '💬 ' + u + ': ' + m, true);
  }

  function handleJoin(data) {
    const now = Date.now();
    if (now - lastLowPriorityEvent.join < 12000) return;
    lastLowPriorityEvent.join = now;
    const u = String(data.user || 'kak').trim();
    enqueueSpeech(
      'Halo ' + u + ', selamat datang di live kita! Yuk absen dari kota mana nih?',
      '👋 ' + u + ' bergabung',
      false
    );
  }

  function handleLike(data) {
    const now = Date.now();
    const u = String(data.user || 'kak').trim();
    const reaction = '❤️ ' + u + ' tap-tap layar';
    if (window.AvatarStudio) window.AvatarStudio.reactToAudience(reaction);
    if (now - lastLowPriorityEvent.like < 15000) return;
    lastLowPriorityEvent.like = now;
    enqueueSpeech(
      'Terima kasih banyak ' + u + ' sudah bantu tap-tap layarnya!',
      reaction,
      false
    );
  }

  function handleFollow(data) {
    const u = String(data.user || 'kak').trim();
    enqueueSpeech(
      'Terima kasih sudah follow ' + u + ', selamat bergabung ya!',
      '➕ ' + u + ' mulai mengikuti',
      false
    );
  }

  function connect() {
    manualClose = false;
    const uname = (window.data?.user || '').trim();
    const url = 'ws://' + 'localhost' + ':8081';
    setStatus('⏳ Menghubungkan ke Termux (' + url + ')...', '#38bdf8');
    try {
      ws = new WebSocket(url);
      ws.onopen = () => {
        connected = true;
        setStatus('🟢 Bridge Aktif • Menyambung ke ' + (uname || 'Live') + '...', '#34d399');
        if (uname) ws.send(JSON.stringify({ type: 'connect', username: uname }));
      };
      ws.onmessage = (ev) => {
        try {
          const d = JSON.parse(ev.data);
          if (d.type === 'chat') handleChat(d);
          else if (d.type === 'gift') handleGift(d);
          else if (d.type === 'join') handleJoin(d);
          else if (d.type === 'like') handleLike(d);
          else if (d.type === 'follow') handleFollow(d);
          else if (d.type === 'status') setStatus('🟢 ' + d.text, '#34d399');
          else if (d.type === 'error') setStatus('⚠️ TikTok: ' + d.text, '#fbbf24');
        } catch (e) {}
      };
      ws.onerror = () => setStatus('❌ Gagal terhubung! Pastikan Termux terbuka.', '#f87171');
      ws.onclose = () => {
        connected = false;
        setStatus('⚫ Bridge TikTok terputus (Mode Simulasi Manual)', '#94a3b8');
        if (!manualClose) setTimeout(connect, 4000);
      };
    } catch (e) { setStatus('❌ Error WebSocket: ' + e.message, '#f87171'); }
  }

  function toggle() {
    if (connected && ws) {
      manualClose = true;
      ws.close();
      q = [];
      busy = false;
      return;
    }
    connect();
  }

  function isBusy() {
    return busy || q.length > 0;
  }

  return { toggle, enqueueSpeech, isBusy };
})();


window.StudioOverlayEditor = (() => {
  let activeEditor = null;
  const MIN_WIDTH = 18;
  const MAX_WIDTH = 92;

  function ensureStyles() {
    if (document.getElementById('studioOverlayEditorStyles')) return;
    const style = document.createElement('style');
    style.id = 'studioOverlayEditorStyles';
    style.textContent = [
      '.studio-overlay-editing{outline:2px solid #67e8f9!important;outline-offset:2px;box-shadow:0 0 18px rgba(34,211,238,.7)!important;z-index:20!important}',
      '.studio-overlay-edit-controls{display:none;position:absolute;top:-35px;right:0;gap:4px;z-index:24;white-space:nowrap}',
      '.studio-overlay-editing .studio-overlay-edit-controls{display:flex}',
      '.studio-overlay-edit-controls button{min-width:30px;height:28px;padding:0 7px;border:1px solid #67e8f9;border-radius:7px;background:rgba(2,12,24,.96);color:#e0faff;font-size:12px;font-weight:700;touch-action:manipulation}',
      '.studio-overlay-edit-handle{display:none;position:absolute;right:-2px;bottom:-2px;width:28px;height:28px;align-items:center;justify-content:center;border:1px solid #cffafe;border-radius:9px 0 7px 0;background:rgba(8,145,178,.95);color:#fff;font-size:16px;touch-action:none;cursor:nwse-resize}',
      '.studio-overlay-editing .studio-overlay-edit-handle{display:flex}'
    ].join('');
    document.head.appendChild(style);
  }

  function attach(element, options) {
    const config = options || {};
    if (!element || element.dataset.overlayEditorReady) {
      return element && element.__studioOverlayEditor;
    }
    ensureStyles();
    const frame = document.getElementById('studioFrame');
    if (!frame) return null;

    let layout = {
      x: config.defaultX || 0,
      y: config.defaultY || 0,
      width: config.defaultWidth || 80,
      fontScale: 1
    };
    try {
      const saved = JSON.parse(localStorage.getItem(config.storageKey) || 'null');
      if (saved && ['x', 'y', 'width'].every((key) => Number.isFinite(saved[key]))) {
        layout = {
          x: Math.max(0, Math.min(100, saved.x)),
          y: Math.max(0, Math.min(100, saved.y)),
          width: Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, saved.width)),
          fontScale: Number.isFinite(saved.fontScale)
            ? Math.max(0.65, Math.min(1.8, saved.fontScale)) : 1
        };
      }
    } catch (error) {
      console.error('Posisi overlay tersimpan tidak valid:', error);
    }

    element.dataset.overlayEditorReady = '1';
    element.style.position = 'absolute';
    element.style.margin = '0';
    element.style.transform = 'none';
    element.style.touchAction = 'none';
    element.style.userSelect = 'none';
    element.style.zIndex = String(config.zIndex || 12);
    if (config.aspectRatio) element.style.aspectRatio = String(config.aspectRatio);

    const controls = document.createElement('div');
    controls.className = 'studio-overlay-edit-controls';
    controls.setAttribute('aria-label', 'Kontrol overlay');
    const addButton = (label, title, action) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.title = title;
      button.setAttribute('aria-label', title);
      button.addEventListener('pointerdown', (event) => event.stopPropagation());
      button.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        action(button);
      });
      controls.appendChild(button);
      return button;
    };

    let editing = false;
    const editor = {
      close() {
        editing = false;
        element.classList.remove('studio-overlay-editing');
        if (activeEditor === editor) activeEditor = null;
      }
    };
    if (config.muteButton) {
      const muteButton = addButton('', 'Bisukan video', () => {
        if (typeof config.onMute === 'function') config.onMute();
        updateMuteButton();
      });
      function updateMuteButton() {
        const muted = typeof config.getMuted === 'function' && config.getMuted();
        muteButton.textContent = muted ? 'Unmute' : 'Mute';
        muteButton.title = muted ? 'Nyalakan audio video' : 'Bisukan video';
        muteButton.setAttribute('aria-label', muteButton.title);
      }
      updateMuteButton();
    }
    if (config.closeButton !== false) {
      addButton('✕', 'Tutup overlay', () => {
        editor.close();
        if (typeof config.onClose === 'function') config.onClose();
        else element.style.display = 'none';
      });
    }
    addButton('✓', 'Selesai dan kunci posisi', () => editor.close());

    const handle = document.createElement('button');
    handle.type = 'button';
    handle.className = 'studio-overlay-edit-handle';
    handle.textContent = '↘';
    handle.setAttribute('aria-label', 'Ubah ukuran overlay');
    element.appendChild(controls);
    element.appendChild(handle);

    function apply() {
      const frameWidth = frame.clientWidth || 1;
      const frameHeight = frame.clientHeight || 1;
      const width = Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, layout.width));
      const heightPercent = config.aspectRatio
        ? width * frameWidth / Number(config.aspectRatio) / frameHeight * 100
        : Math.min(75, element.offsetHeight / frameHeight * 100);
      layout.x = Math.max(0, Math.min(100 - width, layout.x));
      layout.y = Math.max(0, Math.min(Math.max(0, 100 - heightPercent), layout.y));
      element.style.left = layout.x + '%';
      element.style.top = layout.y + '%';
      element.style.width = width + '%';
      if (config.aspectRatio) element.style.height = 'auto';
      if (config.scaleText) {
        const heading = element.querySelector(':scope > div:first-child');
        const lyric = document.getElementById('karaokeLyricScroll');
        if (heading) heading.style.fontSize = (9 * layout.fontScale) + 'px';
        if (lyric) lyric.style.fontSize = (10.5 * layout.fontScale) + 'px';
      }
    }

    function persist() {
      try {
        localStorage.setItem(config.storageKey, JSON.stringify(layout));
      } catch (error) {
        console.error('Gagal menyimpan posisi overlay:', error);
      }
    }

    function setEditing(enabled) {
      if (enabled && activeEditor && activeEditor !== editor) activeEditor.close();
      editing = Boolean(enabled);
      element.classList.toggle('studio-overlay-editing', editing);
      if (editing) activeEditor = editor;
    }

    let gesture = null;
    element.addEventListener('pointerdown', (event) => {
      event.stopPropagation();
      if (!editing || event.target.closest('.studio-overlay-edit-controls')) return;
      gesture = {
        pointerId: event.pointerId,
        resize: event.target.closest('.studio-overlay-edit-handle') !== null,
        x: event.clientX,
        y: event.clientY,
        layout: { ...layout },
        frameWidth: frame.clientWidth || 1,
        frameHeight: frame.clientHeight || 1
      };
      if (config.scaleText) {
        const lyric = document.getElementById('karaokeLyricScroll');
        const currentScale = lyric ? parseFloat(getComputedStyle(lyric).fontSize) / 10.5 : 1;
        gesture.layout.fontScale = Math.max(0.65, Math.min(1.8, currentScale || 1));
      }
      element.setPointerCapture(event.pointerId);
      event.preventDefault();
    });
    element.addEventListener('pointermove', (event) => {
      if (!gesture || event.pointerId !== gesture.pointerId) return;
      const dx = (event.clientX - gesture.x) / gesture.frameWidth * 100;
      const dy = (event.clientY - gesture.y) / gesture.frameHeight * 100;
      if (gesture.resize) {
        layout.width = Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, gesture.layout.width + dx));
        if (config.scaleText) {
          layout.fontScale = Math.max(0.65, Math.min(1.8,
            gesture.layout.fontScale * layout.width / gesture.layout.width));
        }
      } else {
        layout.x = gesture.layout.x + dx;
        layout.y = gesture.layout.y + dy;
      }
      apply();
    });
    const finishGesture = (event) => {
      if (!gesture || event.pointerId !== gesture.pointerId) return;
      gesture = null;
      persist();
    };
    element.addEventListener('pointerup', finishGesture);
    element.addEventListener('pointercancel', finishGesture);
    element.addEventListener('touchstart', (event) => event.stopPropagation(), { passive: true });
    element.addEventListener('click', (event) => {
      if (event.target.closest('.studio-overlay-edit-controls,.studio-overlay-edit-handle')) return;
      event.preventDefault();
      event.stopPropagation();
      if (!editing) setEditing(true);
    });
    document.addEventListener('pointerdown', (event) => {
      if (editing && !element.contains(event.target)) setEditing(false);
    }, true);

    element.__studioOverlayEditor = {
      reset() {
        layout = {
          x: config.defaultX || 0,
          y: config.defaultY || 0,
          width: config.defaultWidth || 80,
          fontScale: 1
        };
        apply();
        persist();
      },
      setAspectRatio(ratio) {
        if (!Number.isFinite(ratio) || ratio <= 0) return;
        config.aspectRatio = Math.max(0.4, Math.min(3.5, ratio));
        element.style.aspectRatio = String(config.aspectRatio);
        apply();
      }
    };
    apply();
    return element.__studioOverlayEditor;
  }

  return { attach };
})();

window.StudioVideoLoop = (() => {
  let vidEl = null, windowEl = null, playlist = [], curIdx = -1, isMir = false, curScale = 1, visualizerMode = false;

  function applyTransform() {
    if (!vidEl) return;
    const sx = isMir ? -curScale : curScale;
    vidEl.style.transform = 'scale(' + sx + ', ' + curScale + ')';
  }

  function ensureVideo() {
    const frame = document.getElementById('studioFrame');
    if (!frame) return null;
    if (!vidEl) {
      windowEl = document.createElement('div');
      windowEl.id = 'studioVideoWindow';
      windowEl.className = 'studio-video-window';
      vidEl = document.createElement('video');
      vidEl.id = 'studioAvatarVid';
      vidEl.autoplay = true;
      vidEl.muted = true;
      vidEl.volume = 0.7;
      vidEl.playsInline = true;
      vidEl.setAttribute('muted', '');
      vidEl.setAttribute('playsinline', '');
      vidEl.setAttribute('webkit-playsinline', '');
      vidEl.style.cssText = 'width:100%;height:100%;object-fit:cover;background:#000;pointer-events:none;transition:transform 0.2s;';
      windowEl.appendChild(vidEl);
      frame.appendChild(windowEl);
      window.StudioOverlayEditor.attach(windowEl, {
        storageKey: 'STUDIO_VIDEO_OVERLAY_LAYOUT_V1',
        defaultX: 62,
        defaultY: 28,
        defaultWidth: 32,
        aspectRatio: 16 / 9,
        zIndex: 12,
        muteButton: true,
        getMuted: () => vidEl.muted,
        onMute: () => {
          vidEl.muted = !vidEl.muted;
          vidEl.toggleAttribute('muted', vidEl.muted);
        },
        onClose: () => {
          windowEl.style.display = 'none';
          vidEl.pause();
        }
      });
      vidEl.addEventListener('loadedmetadata', () => {
        if (vidEl.videoWidth && vidEl.videoHeight && windowEl.__studioOverlayEditor) {
          windowEl.__studioOverlayEditor.setAspectRatio(vidEl.videoWidth / vidEl.videoHeight);
        }
      });
      vidEl.onended = () => {
        if (playlist.length > 1) {
          playAt((curIdx + 1) % playlist.length);
        } else if (playlist.length === 1) {
          vidEl.currentTime = 0;
          vidEl.play().catch(() => {});
        }
      };
    }
    return vidEl;
  }

  function playAt(idx) {
    if (!playlist.length) {
      clearVideo();
      return;
    }
    if (!Number.isInteger(idx) || idx < 0 || idx >= playlist.length) return;
    const v = ensureVideo();
    if (!v) return;
    visualizerMode = false;
    curIdx = idx;
    windowEl.style.display = 'block';
    v.loop = (playlist.length === 1);
    v.src = playlist[curIdx].url;
    v.style.display = 'block';
    v.play().catch(() => {});
    if (window.AvatarStudio) window.AvatarStudio.connectMediaElement(v);
    const img = document.getElementById('studioAvatarImg');
    if (img) img.style.display = 'none';
    const avatar = document.getElementById('studioHostAvatar');
    if (avatar) avatar.style.display = 'none';
    updateVisualModeButton();
    applyTransform();
    renderPlaylistUI();
  }

  function updateVisualModeButton() {
    const button = document.getElementById('btnToggleVideoVisual');
    if (!button) return;
    button.textContent = visualizerMode
      ? '▶️ Kembali ke video'
      : '🎛️ Tampilkan avatar + visualizer';
    button.setAttribute('aria-pressed', String(visualizerMode));
    button.disabled = playlist.length === 0;
  }

  function toggleVisualMode() {
    if (!playlist.length || !vidEl) return false;
    visualizerMode = !visualizerMode;
    const avatar = document.getElementById('studioHostAvatar');
    if (visualizerMode) {
      vidEl.pause();
      windowEl.style.display = 'none';
      if (avatar) avatar.style.display = 'flex';
    } else {
      windowEl.style.display = 'block';
      if (avatar) avatar.style.display = 'none';
      vidEl.play().catch((error) => console.error('Gagal melanjutkan video studio:', error));
    }
    updateVisualModeButton();
    return visualizerMode;
  }

  function renderPlaylistUI() {
    const listBox = document.getElementById('videoLoopList');
    const statLbl = document.getElementById('videoLoopCountLbl');
    if (statLbl) {
      statLbl.style.color = playlist.length ? '#34d399' : '#94a3b8';
      statLbl.innerText = playlist.length
        ? ('✅ ' + playlist.length + ' video pada bingkai overlay (berputar otomatis)')
        : '⚫ Belum ada video terupload';
    }
    if (!listBox) return;
    if (!playlist.length) {
      listBox.innerHTML = '';
      return;
    }
    listBox.innerHTML = playlist.map((item, i) => {
      const act = i === curIdx;
      const bg = act ? 'rgba(16,185,129,0.2)' : 'rgba(15,23,42,0.85)';
      const bd = act ? '#10b981' : '#334155';
      return '<div style="display:flex;align-items:center;gap:6px;padding:6px 8px;border-radius:7px;background:' + bg + ';border:1px solid ' + bd + ';margin-top:5px">' +
        '<div onclick="StudioVideoLoop.playAt(' + i + ')" style="flex:1;min-width:0;cursor:pointer;text-align:left">' +
        '<div style="font-size:11px;font-weight:bold;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + (i + 1) + '. ' + escapeStudioHtml(item.name) + '</div>' +
        '<div style="font-size:9.5px;color:' + (act ? '#34d399' : '#94a3b8') + '">' + item.sizeMb + ' MB' + (act ? ' • ▶️ Sedang Diputar' : ' • Ketuk untuk putar') + '</div>' +
        '</div>' +
        '<button type="button" aria-label="Pindah ke atas" onclick="StudioVideoLoop.moveAt(' + i + ',-1)" style="padding:4px 6px;border:1px solid #475569;border-radius:5px;background:#1e293b;color:#e2e8f0;font-size:10px;cursor:pointer">▲</button>' +
        '<button type="button" aria-label="Pindah ke bawah" onclick="StudioVideoLoop.moveAt(' + i + ',1)" style="padding:4px 6px;border:1px solid #475569;border-radius:5px;background:#1e293b;color:#e2e8f0;font-size:10px;cursor:pointer">▼</button>' +
        '<button type="button" onclick="StudioVideoLoop.removeAt(' + i + ')" style="padding:4px 7px;border:none;border-radius:5px;background:#ef4444;color:#fff;font-size:10px;font-weight:bold;cursor:pointer">✕</button>' +
        '</div>';
    }).join('');
  }

  function loadVideo(inp) {
    const files = inp && inp.files ? Array.from(inp.files) : [];
    if (!files.length) return;
    const supported = files.filter((f) =>
      /^video\/(mp4|webm)$/i.test(f.type) || /\.(mp4|webm)$/i.test(f.name)
    );
    const uploadStatus = document.getElementById('videoLoopUploadStatus');
    if (supported.length !== files.length && uploadStatus) {
      uploadStatus.style.color = '#fbbf24';
      uploadStatus.innerText = '⚠️ ' + supported.length + ' video ditambahkan; file non-MP4/WebM diabaikan.';
    } else if (uploadStatus) {
      uploadStatus.style.color = '#34d399';
      uploadStatus.innerText = supported.length + ' video berhasil ditambahkan.';
    }
    if (!supported.length) return 0;
    const wasEmpty = playlist.length === 0;
    supported.forEach((f) => {
      playlist.push({
        name: f.name,
        sizeMb: (f.size / (1024 * 1024)).toFixed(1),
        url: URL.createObjectURL(f)
      });
    });
    if (wasEmpty) playAt(0);
    else renderPlaylistUI();
    updateVisualModeButton();
    const box = document.getElementById('avatarStudioNotice');
    if (box) {
      box.style.display = 'block';
      box.innerHTML = '🎬 <b>' + playlist.length + ' Video Loop aktif!</b> Berputar otomatis bergantian.';
    }
    if (window.data) window.data.hasVideoLoop = true;
    if (typeof window.validateGoLiveReady === 'function') window.validateGoLiveReady();
    return supported.length;
  }

  function moveAt(idx, delta) {
    if (!Number.isInteger(idx) || !Number.isInteger(delta) ||
        idx < 0 || idx >= playlist.length) return;
    const target = idx + delta;
    if (target < 0 || target >= playlist.length) return;
    const [item] = playlist.splice(idx, 1);
    playlist.splice(target, 0, item);
    if (curIdx === idx) curIdx = target;
    else if (idx < curIdx && target >= curIdx) curIdx--;
    else if (idx > curIdx && target <= curIdx) curIdx++;
    renderPlaylistUI();
  }

  function removeAt(idx) {
    if (idx < 0 || idx >= playlist.length) return;
    URL.revokeObjectURL(playlist[idx].url);
    playlist.splice(idx, 1);
    if (!playlist.length) {
      clearVideo();
      if (window.data) window.data.hasVideoLoop = false;
      if (typeof window.validateGoLiveReady === 'function') window.validateGoLiveReady();
    } else if (idx === curIdx) {
      playAt(idx % playlist.length);
    } else if (idx < curIdx) {
      curIdx--;
      renderPlaylistUI();
    } else {
      renderPlaylistUI();
    }
  }

  function clearVideo() {
    playlist.forEach((p) => URL.revokeObjectURL(p.url));
    playlist = [];
    curIdx = -1;
    visualizerMode = false;
    if (vidEl) { vidEl.pause(); vidEl.removeAttribute('src'); }
    if (windowEl) windowEl.style.display = 'none';
    const img = document.getElementById('studioAvatarImg');
    if (img) img.style.display = 'block';
    const avatar = document.getElementById('studioHostAvatar');
    if (avatar) avatar.style.display = 'flex';
    renderPlaylistUI();
    updateVisualModeButton();
  }

  function getCount() {
    return playlist.length;
  }

  function syncState(mirror, scale) {
    if (typeof mirror === 'boolean') isMir = mirror;
    if (typeof scale === 'number') curScale = scale;
    applyTransform();
  }

  updateVisualModeButton();
  return { loadVideo, playAt, moveAt, removeAt, clearVideo, getCount, syncState, toggleVisualMode };
})();


window.StudioFullscreen = (() => {
  return {
    toggle() {
      if (typeof window.startLiveBroadcast === 'function' && typeof window.stopLiveBroadcast === 'function') {
        const bar = document.getElementById('liveHostBar');
        if (bar && bar.style.display === 'flex') window.stopLiveBroadcast();
        else window.startLiveBroadcast();
      }
    }
  };
})();

window.KaraokeDraggable = (() => {
  function init() {
    const el = document.getElementById('studioKaraokeMini');
    if (!el) return;
    return window.StudioOverlayEditor.attach(el, {
      storageKey: 'STUDIO_KARAOKE_OVERLAY_LAYOUT_V1',
      defaultX: 9,
      defaultY: 74,
      defaultWidth: 82,
      zIndex: 15,
      scaleText: true
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
  return {
    init,
    resetPos() {
      const el = document.getElementById('studioKaraokeMini');
      if (el && el.__studioOverlayEditor) el.__studioOverlayEditor.reset();
    }
  };
})();

window.StudioFrameGesture = (() => {
  let enabled = false, tx = 0, ty = 0, sc = 1, sx = 0, sy = 0, drag = false, pDist = 0, sSc = 1;
  const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);

  function apply() {
    const f = document.getElementById('studioFrame');
    if (!f) return;
    f.style.transformOrigin = 'center center';
    f.style.transform = (tx || ty || sc !== 1) ? ('translate(' + tx + 'px,' + ty + 'px) scale(' + sc + ')') : '';
    if (f.style.position !== 'fixed') {
      f.style.zIndex = (tx || ty || sc !== 1) ? '30' : '';
    }
  }

  function bind() {
    const f = document.getElementById('studioFrame');
    if (!f || f.dataset.fgReady) return;
    f.dataset.fgReady = '1';
    f.addEventListener('touchstart', (e) => {
      if (!enabled) return;
      if (e.touches.length === 2) { drag = false; pDist = dist(e.touches); sSc = sc; }
      else if (e.touches.length === 1) { drag = true; sx = e.touches[0].clientX - tx; sy = e.touches[0].clientY - ty; }
    }, { passive: false });
    f.addEventListener('touchmove', (e) => {
      if (!enabled) return;
      if (e.touches.length === 2 && pDist > 0) {
        e.preventDefault();
        sc = Math.max(0.55, Math.min(2.4, +(sSc * (dist(e.touches) / pDist)).toFixed(2)));
        apply();
      } else if (drag && e.touches.length === 1) {
        e.preventDefault();
        tx = Math.max(-180, Math.min(180, e.touches[0].clientX - sx));
        ty = Math.max(-240, Math.min(240, e.touches[0].clientY - sy));
        apply();
      }
    }, { passive: false });
    f.addEventListener('touchend', (e) => {
      if (e.touches.length < 2) pDist = 0;
      if (e.touches.length === 0) drag = false;
    });
  }

  function setEnabled(on) {
    enabled = Boolean(on); bind();
    const f = document.getElementById('studioFrame');
    if (f) f.style.touchAction = enabled ? 'none' : 'auto';
  }
  function reset() { tx = 0; ty = 0; sc = 1; apply(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bind);
  else bind();
  return { setEnabled, reset };
})();

window.StudioLiveEffects = (() => {
  let mode = 'off';
  const order = ['both', 'lamp', 'flower', 'off'];
  const labels = { both: '⚡ Petir+Bunga', lamp: '⚡ Petir ON', flower: '🌸 Bunga ON', off: '⚡ Efek: Off' };

  function ensureCss() {
    if (document.getElementById('studioFxCss')) return;
    const st = document.createElement('style');
    st.id = 'studioFxCss';
    st.textContent = [
      '@keyframes sfxFall{0%{top:-8%;transform:translateX(0) rotate(0deg);opacity:0}',
      '15%{opacity:.95}50%{transform:translateX(14px) rotate(160deg)}',
      '85%{opacity:.95}100%{top:105%;transform:translateX(-10px) rotate(320deg);opacity:0}}'
    ].join('');
    document.head.appendChild(st);
  }

  function ensureLayer() {
    ensureCss();
    const f = document.getElementById('studioFrame');
    if (!f) return null;
    let layer = document.getElementById('studioFxLayer');
    if (!layer) {
      layer = document.createElement('div');
      layer.id = 'studioFxLayer';
      layer.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:8;overflow:hidden;border-radius:inherit;';
      const glow = document.createElement('div');
      glow.id = 'sfxLampGlow';
      glow.style.cssText = 'display:none;position:absolute;inset:0;border-radius:inherit;pointer-events:none;';
      const flw = document.createElement('div');
      flw.id = 'sfxFlowers';
      flw.style.cssText = 'display:none;position:absolute;inset:0;pointer-events:none;';
      for (let i = 0; i < 10; i++) {
        const sp = document.createElement('span');
        sp.innerText = i % 3 === 0 ? '🌺' : (i % 2 === 0 ? '🌸' : '💮');
        sp.style.cssText = 'position:absolute;top:-8%;left:' + (6 + i * 9) + '%;font-size:' + (11 + (i % 3) * 3) + 'px;pointer-events:none;animation:sfxFall ' + (3.6 + (i % 4) * 0.8) + 's linear ' + (i * 0.45) + 's infinite;';
        flw.appendChild(sp);
      }
      layer.append(glow, flw);
      f.appendChild(layer);
    }
    return layer;
  }

  function setMode(m) {
    mode = order.includes(m) ? m : 'off';
    ensureLayer();
    const g = document.getElementById('sfxLampGlow');
    const fl = document.getElementById('sfxFlowers');
    if (g) g.style.display = (mode === 'lamp' || mode === 'both') ? 'block' : 'none';
    if (fl) fl.style.display = (mode === 'flower' || mode === 'both') ? 'block' : 'none';
    ['btnFxFullscreenLive', 'btnS6Fx'].forEach((id) => {
      const b = document.getElementById(id);
      if (b) b.innerText = labels[mode];
    });
  }

  function cycle() { setMode(order[(order.indexOf(mode) + 1) % order.length]); }
  return { setMode, cycle, getMode: () => mode };
})();
