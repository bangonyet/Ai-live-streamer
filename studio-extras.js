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
    wrap.style.cssText = 'display:none;position:fixed;inset:0;z-index:10005;' +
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
    const isHiburan = window.data && window.data.niche === 'HIBURAN';
    const mini = document.getElementById('studioKaraokeMini');
    if (mini) mini.style.display = isHiburan ? 'block' : 'none';
    if (window.KaraokeLrc) {
      window.KaraokeLrc.resetAll();
      const scr = document.getElementById('karaokeLyricScroll');
      if (scr) scr.innerText = '🎵 ' + it.title;
    }
    if (typeof window.playHostMusicTrack === 'function') {
      window.playHostMusicTrack(it.videoId, it.title);
    }
    if (isHiburan && window.KaraokeLrc) {
      const q = cleanSongTitle(it.title) || it.title;
      window.KaraokeLrc.searchLrclib(q);
    }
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


window.hostKaraokeMode = false;
window.KaraokeQueue = (() => {
  let list = [], curIdx = -1;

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
      .replace(/^(req|request|lagu|nyanyi|putar|minta|tolong|kak|min)\b[\s.:,-]*/gi, '')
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
      const r = await fetch('/api/ytsearch?q=' + encodeURIComponent(item.query + suffix));
      const d = await r.json();
      if (r.ok && d.results && d.results.length) {
        item.candidates = d.results;
        item.title = d.results[0].title;
      } else {
        item.title = '❌ Tidak ditemukan: ' + item.query;
      }
    } catch (e) {
      item.title = '❌ Gagal mencari: ' + item.query;
    }
    render();
  }
  async function addFromComment(user, rawMsg) {
    const song = extractSongName(rawMsg);
    if (!song) return;
    const qBox = document.getElementById('karaokeQueueBox');
    if (qBox) qBox.style.display = 'block';
    const item = { user, query: song, title: '', candidates: [], candIdx: 0 };
    list.push(item);
    await fetchTrackForItem(item);
    if (curIdx === -1 && item.candidates.length) playAt(list.indexOf(item));
  }

  function playAt(idx) {
    const it = list[idx];
    const cand = it && it.candidates ? it.candidates[it.candIdx] : null;
    if (!it || !cand) return;
    curIdx = idx;
    it.title = cand.title;
    render();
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
    playNext();
  }

  function playNext() {
    for (let i = curIdx + 1; i < list.length; i++) {
      if (list[i] && list[i].candidates && list[i].candidates.length) { playAt(i); return; }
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
      const hasVid = it.candidates && it.candidates.length > 0;
      const bg = act ? 'rgba(16,185,129,0.2)' : 'rgba(15,23,42,0.85)';
      const bd = act ? '#10b981' : '#334155';
      const btnPlay = hasVid ? '<button type="button" onclick="KaraokeQueue.playAt(' + i + ')" style="padding:3px 7px;border:none;border-radius:4px;background:#10b981;color:#064e3b;font-weight:bold;font-size:10px;cursor:pointer;">▶</button>' : '';
      return '<div style="display:flex;align-items:center;gap:6px;padding:5px 7px;border-radius:6px;background:' + bg + ';border:1px solid ' + bd + ';"><div style="flex:1;min-width:0;"><div style="font-size:10.5px;font-weight:bold;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + (i + 1) + '. ' + it.title + '</div><div style="font-size:9.5px;color:#94a3b8;">Req: ' + it.user + (act ? ' • 🔊 Diputar' : '') + '</div></div>' + btnPlay + '<button type="button" onclick="KaraokeQueue.removeAt(' + i + ')" style="padding:3px 6px;border:none;border-radius:4px;background:#ef4444;color:#fff;font-size:10px;cursor:pointer;">✕</button></div>';
    }).join('');
  }

  return { toggleKaraokeMode, addFromComment, playAt, playNext, handleTrackError, removeAt };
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
  let ws = null, connected = false, q = [], busy = false;

    function setStatus(txt, col) {
    ['ttBridgeStatus', 's6BridgeInfo'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) { el.style.color = col || '#94a3b8'; el.innerText = txt; }
    });
  }


  function enqueueSpeech(text, subText) {
    if (!text) return;
    if (q.length >= 6) q.shift();
    q.push({ text, subText: subText || text });
    processQueue();
  }

  function processQueue() {
    if (busy || !q.length) return;
    busy = true;
    const item = q.shift();
    const sub = document.getElementById('studioSubCaption');
    if (sub) sub.innerText = item.subText;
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
    enqueueSpeech(msg, '🎁 ' + u + ' mengirim ' + giftLabel);
  }
  function handleChat(data) {
    const u = String(data.user || '@penonton').trim();
    const m = String(data.comment || '').trim();
    if (!m) return;
    const niche = window.data?.niche || 'EDUKASI';
    if (niche === 'HIBURAN' && /req|request|lagu|nyanyi|putar/i.test(m)) {
      if (window.KaraokeQueue) window.KaraokeQueue.addFromComment(u, m);
      enqueueSpeech('Siap kak ' + u + ', lagu request-nya sudah masuk antrean ya!');
      return;
    }
        if (niche === 'JUALAN' && window.NicheJualan) {
      window.NicheJualan.handleComment(u, m);
      return;
    }

    const reply = window.SmartLiveResponder
      ? window.SmartLiveResponder.replyToComment(u, m, niche)
      : 'Terima kasih sudah komen ' + u + '!';
    enqueueSpeech(reply, '💬 ' + u + ': ' + m);
  }

  function toggle() {
    if (connected && ws) { ws.close(); return; }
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
          else if (d.type === 'status') setStatus('🟢 ' + d.text, '#34d399');
          else if (d.type === 'error') setStatus('⚠️ TikTok: ' + d.text, '#fbbf24');
        } catch (e) {}
      };
      ws.onerror = () => setStatus('❌ Gagal terhubung! Pastikan Termux terbuka.', '#f87171');
      ws.onclose = () => {
        connected = false; q = []; busy = false;
        setStatus('⚫ Bridge TikTok terputus (Mode Simulasi Manual)', '#94a3b8');
      };
    } catch (e) { setStatus('❌ Error WebSocket: ' + e.message, '#f87171'); }
  }

  return { toggle, enqueueSpeech };
})();

window.StudioVideoLoop = (() => {
  let vidEl = null, curUrl = '', isMir = false, curScale = 1;

  function applyTransform() {
    if (!vidEl) return;
    const sx = isMir ? -curScale : curScale;
    vidEl.style.transform = 'scale(' + sx + ', ' + curScale + ')';
  }

  function ensureVideo() {
    const frame = document.getElementById('studioFrame');
    if (!frame) return null;
    if (!vidEl) {
      vidEl = document.createElement('video');
      vidEl.id = 'studioAvatarVid';
      vidEl.autoplay = true;
      vidEl.loop = true;
      vidEl.muted = true;
      vidEl.playsInline = true;
      vidEl.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;z-index:1;pointer-events:none;';
      frame.insertBefore(vidEl, frame.firstChild);
    }
    return vidEl;
  }

  function loadVideo(inp) {
    if (!inp || !inp.files || !inp.files[0]) return;
    const v = ensureVideo();
    if (!v) return;
    if (curUrl) URL.revokeObjectURL(curUrl);
    curUrl = URL.createObjectURL(inp.files[0]);
    v.src = curUrl;
    v.style.display = 'block';
    v.play().catch(() => {});
    const img = document.getElementById('studioAvatarImg');
    if (img) img.style.display = 'none';
    applyTransform();
    const box = document.getElementById('avatarStudioNotice');
    if (box) {
      box.style.display = 'block';
      box.innerHTML = '🎬 <b>Video Loop aktif!</b> Gerakan terus berjalan agar lolos moderasi gambar statis.';
    }
  }

  function clearVideo() {
    if (vidEl) { vidEl.pause(); vidEl.style.display = 'none'; }
    const img = document.getElementById('studioAvatarImg');
    if (img) img.style.display = 'block';
  }

  function syncState(mirror, scale) {
    if (typeof mirror === 'boolean') isMir = mirror;
    if (typeof scale === 'number') curScale = scale;
    applyTransform();
  }

  return { loadVideo, clearVideo, syncState };
})();
window.StudioFullscreen = (() => {
  let active = false, barEl = null, fitCover = true;
  let cfg = { zoom: 1, offX: 0, offY: 0, wPct: 100, hPct: 100 };

  function applyMedia() {
    const frame = document.getElementById('studioFrame');
    if (frame && active) {
      frame.style.width = cfg.wPct + 'vw';
      frame.style.height = cfg.hPct + 'dvh';
      frame.style.left = ((100 - cfg.wPct) / 2) + 'vw';
      frame.style.top = ((100 - cfg.hPct) / 2) + 'dvh';
    }
    const mode = fitCover ? 'cover' : 'contain';
    const tr = 'translate(' + cfg.offX + 'px,' + cfg.offY + 'px) scale(' + cfg.zoom + ')';
    ['studioAvatarImg', 'studioAvatarVid'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) { el.style.objectFit = mode; el.style.transform = tr; }
    });
    const bFit = document.getElementById('btnFitFullscreenLive');
    if (bFit) bFit.innerText = fitCover ? '↔️ Pas' : '↕️ Penuh';
  }

  function adjustScreen(prop, delta) {
    if (prop === 'zoom') cfg.zoom = Math.max(0.6, Math.min(1.8, +(cfg.zoom + delta).toFixed(2)));
    if (prop === 'offX') cfg.offX = Math.max(-180, Math.min(180, cfg.offX + delta));
    if (prop === 'offY') cfg.offY = Math.max(-220, Math.min(220, cfg.offY + delta));
    if (prop === 'wPct') cfg.wPct = Math.max(60, Math.min(100, cfg.wPct + delta));
    if (prop === 'hPct') cfg.hPct = Math.max(60, Math.min(100, cfg.hPct + delta));
    applyMedia();
  }

  function resetScreen() {
    cfg = { zoom: 1, offX: 0, offY: 0, wPct: 100, hPct: 100 };
    fitCover = true; applyMedia();
  }
  function applyOverlaySafeZone(isFull) {
    const frame = document.getElementById('studioFrame');
    if (!frame) return;
    if (frame.children[0]) frame.children[0].style.padding = isFull ? '52px 14px 6px' : '6px';
    if (frame.children[1]) {
      frame.children[1].style.margin = isFull ? 'auto 54px 8px 10px' : 'auto 0 0 0';
      frame.children[1].style.gap = isFull ? '8px' : '3px';
    }
    if (frame.children[2]) frame.children[2].style.padding = isFull ? '10px 56px 145px 14px' : '6px';
    const szMap = [
      ['studioCaption', isFull ? '14px' : '9px'], ['studioSubCaption', isFull ? '12.5px' : '8px'],
      ['karaokeLyricScroll', isFull ? '13px' : '7.5px'], ['qnaAskUser', isFull ? '11px' : '7px'],
      ['qnaAskText', isFull ? '12.5px' : '8px'], ['etalaseBadgeTxt', isFull ? '11px' : '7px'],
      ['etalaseTitleTxt', isFull ? '13px' : '8.5px']
    ];
    szMap.forEach(([id, sz]) => { const el = document.getElementById(id); if (el) el.style.fontSize = sz; });
  }

  function ensureControls() {
    if (barEl) return barEl;
    barEl = document.createElement('div');
    barEl.id = 'fullscreenLiveControls';
    barEl.style.cssText = 'display:none;position:fixed;top:10px;right:10px;z-index:10002;gap:4px;flex-wrap:wrap;justify-content:flex-end;max-width:94vw;';
    const mkBtn = (txt, col, fn) => {
      const b = document.createElement('button');
      b.type = 'button'; b.innerText = txt;
      b.style.cssText = 'padding:5px 8px;border-radius:7px;cursor:pointer;border:1px solid rgba(255,255,255,0.35);background:rgba(15,23,42,0.78);color:' + col + ';font-size:10.5px;font-weight:bold;';
      b.onclick = fn; return b;
    };
       const bFx = mkBtn('✨ Aura', '#67e8f9', () => { if (window.StudioVisualFx) window.StudioVisualFx.cycleMode(); });
    bFx.id = 'btnFxFullscreenLive';
    const bSong = mkBtn('🎧 Lagu', '#f0abfc', () => { if (window.HostMusicOverlay) window.HostMusicOverlay.open(); });
    const bProd = mkBtn('🛍️ Produk', '#34d399', () => { if (window.NicheJualan) window.NicheJualan.cycleNextProduct(); });
    bProd.id = 'btnProdFullscreenLive';
    const bFit = mkBtn('↔️ Pas', '#38bdf8', () => { fitCover = !fitCover; applyMedia(); });
    bFit.id = 'btnFitFullscreenLive';
    const bExit = mkBtn('✕ Keluar', '#fff', toggle);
    barEl.append(bFx, bSong, bProd, bFit, bExit);
    document.body.appendChild(barEl);
    return barEl;
  }

  function toggle() {
    const frame = document.getElementById('studioFrame');
    if (!frame) return;
    active = !active;
    window.pauseGalaxyLoop = active;
    const bar = ensureControls();
    const bProd = document.getElementById('btnProdFullscreenLive');
    if (bProd) bProd.style.display = (window.data && window.data.niche === 'JUALAN') ? 'inline-block' : 'none';
    if (active) {
      frame.dataset.oldStyle = frame.getAttribute('style') || '';
      frame.style.cssText = 'position:fixed;inset:0;width:100vw;height:100dvh;margin:0;border-radius:0;border:none;z-index:10000;background:#060913;display:flex;flex-direction:column;justify-content:space-between;overflow:hidden;';
      bar.style.display = 'flex';
      applyMedia(); applyOverlaySafeZone(true);
      if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {});
    } else {
      frame.setAttribute('style', frame.dataset.oldStyle || '');
      bar.style.display = 'none';
      applyOverlaySafeZone(false);
      if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
    }
  }


  return { toggle, adjustScreen, resetScreen };
})();

window.KaraokeDraggable = (() => {
  let ox = 0, oy = 0, sx = 0, sy = 0, dragging = false;
  let wScale = 100, hPad = 4, fontSz = 10;

  function applyBox() {
    const el = document.getElementById('studioKaraokeMini');
    const bar = document.getElementById('karaokeEqBar');
    const scr = document.getElementById('karaokeLyricScroll');
    if (!el) return;
    el.style.width = wScale + '%';
    el.style.margin = '0 auto';
    el.style.transform = 'translate(' + ox + 'px,' + oy + 'px)';
    if (bar) bar.style.padding = hPad + 'px 6px';
    if (scr) scr.style.fontSize = fontSz + 'px';
  }

  function resizeBox(dw, dh) {
    wScale = Math.max(55, Math.min(115, wScale + dw));
    hPad = Math.max(2, Math.min(26, hPad + dh));
    fontSz = Math.max(7.5, Math.min(20, +(fontSz + (dh * 0.4)).toFixed(1)));
    applyBox();
  }

  function nudgePos(dx, dy) {
    ox = Math.max(-180, Math.min(180, ox + dx));
    oy = Math.max(-420, Math.min(120, oy + dy));
    applyBox();
  }

  function init() {
    const el = document.getElementById('studioKaraokeMini');
    if (!el || el.dataset.dragReady) return;
    el.dataset.dragReady = '1';
    const onStart = (cx, cy) => { dragging = true; sx = cx - ox; sy = cy - oy; };
    const onMove = (cx, cy) => { if (dragging) { ox = cx - sx; oy = cy - sy; applyBox(); } };
    const onEnd = () => { dragging = false; };
    el.addEventListener('touchstart', e => { if (e.touches[0]) onStart(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
    el.addEventListener('touchmove', e => { if (e.touches[0]) onMove(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('mousedown', e => onStart(e.clientX, e.clientY));
    window.addEventListener('mousemove', e => onMove(e.clientX, e.clientY));
    window.addEventListener('mouseup', onEnd);
  }

  function resetPos() {
    ox = 0; oy = 0; wScale = 100; hPad = 4; fontSz = 10;
    const el = document.getElementById('studioKaraokeMini');
    if (el) { el.style.width = ''; el.style.transform = ''; }
    applyBox();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
  return { init, resetPos, resizeBox, nudgePos };
})();
window.StudioVisualFx = (() => {
  let mode = 'aura', layer = null, styleEl = null;

  function ensureCss() {
    if (styleEl) return;
    styleEl = document.createElement('style');
    styleEl.textContent = [
      '@keyframes fxPetalFall{0%{transform:translateY(-12%) rotate(0deg);opacity:0}',
      '15%{opacity:.85}85%{opacity:.85}100%{transform:translateY(112vh) rotate(340deg);opacity:0}}',
      '@keyframes fxAuraPulse{0%,100%{opacity:.45;transform:scale(1)}50%{opacity:.95;transform:scale(1.03)}}',
      '@keyframes fxSparkRise{0%{transform:translateY(30px) scale(.7);opacity:0}',
      '50%{opacity:.9}100%{transform:translateY(-70px) scale(1.2);opacity:0}}'
    ].join('');
    document.head.appendChild(styleEl);
  }

  function ensureLayer() {
    const frame = document.getElementById('studioFrame');
    if (!frame) return null;
    ensureCss();
    if (!layer) {
      layer = document.createElement('div');
      layer.id = 'studioFxLayer';
      layer.style.cssText = 'position:absolute;inset:0;z-index:2;pointer-events:none;overflow:hidden;';
      frame.insertBefore(layer, frame.children[1] || null);
    }
    return layer;
  }

  function renderPetals(box) {
    box.innerHTML = '';
    const icons = ['🌸', '🌺', '💮', '🍃'];
    for (let i = 0; i < 11; i++) {
      const p = document.createElement('span');
      p.innerText = icons[i % icons.length];
      const left = (i * 9 + 4) % 95;
      const dur = 6 + (i % 5) * 1.4;
      const del = -(i * 0.9);
      const sz = 12 + (i % 3) * 4;
      p.style.cssText = 'position:absolute;top:-24px;left:' + left + '%;font-size:' + sz + 'px;' +
        'animation:fxPetalFall ' + dur + 's linear ' + del + 's infinite;filter:drop-shadow(0 0 4px rgba(244,114,182,.5));';
      box.appendChild(p);
    }
  }
  function renderAura(box) {
    box.innerHTML = '';
    const rim = document.createElement('div');
    rim.style.cssText = 'position:absolute;inset:0;box-shadow:inset 0 0 28px rgba(56,189,248,.65),inset 0 0 60px rgba(168,85,247,.35);' +
      'animation:fxAuraPulse 2.6s ease-in-out infinite;';
    const bodyGlow = document.createElement('div');
    bodyGlow.style.cssText = 'position:absolute;left:15%;right:15%;top:18%;bottom:8%;border-radius:50%;' +
      'background:radial-gradient(ellipse at center,rgba(56,189,248,.18) 0%,rgba(192,132,252,.14) 55%,transparent 75%);' +
      'animation:fxAuraPulse 2s ease-in-out infinite;';
    box.append(rim, bodyGlow);
    for (let i = 0; i < 8; i++) {
      const sp = document.createElement('span');
      const left = 18 + (i * 9);
      const top = 35 + (i % 4) * 14;
      sp.style.cssText = 'position:absolute;left:' + left + '%;top:' + top + '%;width:4px;height:14px;border-radius:4px;' +
        'background:linear-gradient(180deg,#67e8f9,#c084fc);box-shadow:0 0 8px #38bdf8;' +
        'animation:fxSparkRise ' + (1.8 + (i % 3) * 0.6) + 's ease-in-out ' + (i * 0.3) + 's infinite;';
      box.appendChild(sp);
    }
  }

  function setMode(nextMode) {
    mode = nextMode || 'off';
    const box = ensureLayer();
    if (!box) return;
    if (mode === 'bunga') renderPetals(box);
    else if (mode === 'aura') renderAura(box);
    else box.innerHTML = '';
    const lbl = document.getElementById('btnFxFullscreenLive');
    if (lbl) lbl.innerText = mode === 'aura' ? '✨ Aura' : (mode === 'bunga' ? '🌸 Bunga' : '🚫 Efek');
  }

  function cycleMode() {
    const order = ['aura', 'bunga', 'off'];
    setMode(order[(order.indexOf(mode) + 1) % order.length]);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setMode('aura'));
  else setMode('aura');
  return { setMode, cycleMode };
})();
