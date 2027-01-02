(function (global) {
  'use strict';

  const NicheHiburan = {
    isPlayingMusic: false,

    activate() {
      const frame = document.getElementById('studioFrame');
      const boxUmum = document.getElementById('boxMateriUmum');
      const boxJualan = document.getElementById('boxMateriJualan');
      const titleEl = document.getElementById('materiBoxTitle');
      const inTitle = document.getElementById('liveTitleInput');
      const inScript = document.getElementById('liveScriptInput');
      const fEdu = document.getElementById('boxFiturEdukasi');
      const fHib = document.getElementById('boxFiturHiburan');
      const ovQna = document.getElementById('studioQnaOverlay');
      const ovEta = document.getElementById('studioEtalaseOverlay');

      if (frame) frame.style.borderColor = '#c084fc';
      if (boxUmum) boxUmum.style.display = 'block';
      if (boxJualan) boxJualan.style.display = 'none';
      if (fEdu) fEdu.style.display = 'none';
      if (fHib) fHib.style.display = 'block';
      if (ovQna) ovQna.style.display = 'none';
      if (ovEta) ovEta.style.display = 'none';

      if (titleEl) {
        titleEl.innerText = '🎭 Topik Hiburan & Obrolan Interaktif';
        titleEl.style.color = '#c084fc';
      }
      if (inTitle) inTitle.placeholder = 'Tema Live (misal: Karaoke Santai / Tebak-Tebakan Seru)';
      if (inScript) inScript.placeholder = 'Tulis topik obrolan santai, candaan, atau sapaan penonton...';

      this.syncLyricVisibility();
    },

    setMusicPlaying(playing) {
      this.isPlayingMusic = Boolean(playing);
      this.syncLyricVisibility();
    },

    syncLyricVisibility() {
      const ovKar = document.getElementById('studioKaraokeMini');
      if (!ovKar) return;
      const isHiburan = (global.data && global.data.niche === 'HIBURAN');
      if (isHiburan && this.isPlayingMusic) {
        ovKar.style.display = 'block';
        this.updateLyrics();
      } else {
        ovKar.style.display = 'none';
      }
    },

    updateLyrics() {
      const raw = (document.getElementById('karaokeLyricsIn')?.value || '').trim();
      const scrollEl = document.getElementById('karaokeLyricScroll');
      if (!scrollEl) return;
      if (raw) {
        scrollEl.innerText = '♪ ' + raw.replace(/\n+/g, '   •   ') + ' ♪';
      } else if (global.KaraokeQueue?.getSnapshot?.().length) {
        const current = global.KaraokeQueue.getSnapshot()[0];
        scrollEl.innerText = '♪ Antrean: ' + current.title + ' (' + current.user + ') ♪';
      } else {
        scrollEl.innerText = '♪ Musik Karaoke Sedang Diputar... Selamat Bernyanyi! ♪';
      }
    },

    handleRequest(user, msg) {
      const cleanName = (user || '@penonton').replace('@', '');
      const reqMatch = String(msg || '').match(/^!?(?:request|req|nyanyi|lagu|putar)\b[\s.:,-]*(.+)$/i);
      if (!reqMatch) return false;

      const songTitle = reqMatch[1].trim();
      if (!global.KaraokeQueue
          || typeof global.KaraokeQueue.addFromComment !== 'function'
          || typeof global.KaraokeQueue.getSnapshot !== 'function') return false;
      global.KaraokeQueue.addFromComment(user || '@penonton', msg)
        .catch((error) => console.error('Request lagu gagal diproses:', error));
      this.renderQueue();
      const position = global.KaraokeQueue.getSnapshot().length;
      const reply = 'Siap kak ' + cleanName + '! Request lagu ' + songTitle + ' sudah masuk antrean nomor ' + position + ' ya, ditunggu sebentar!';
      const sub = document.getElementById('studioSubCaption');
      if (sub) sub.innerText = reply;
      if (typeof global.speakTextSafe === 'function') global.speakTextSafe(reply);
      return true;
    },

    renderQueue() {
      const box = document.getElementById('karaokeQueueBox');
      const txt = document.getElementById('karaokeQueueTxt');
      if (!box || !txt) return;
      box.style.display = 'block';
      const queue = global.KaraokeQueue?.getSnapshot?.() || [];
      txt.innerText = queue.length
        ? queue.map((item, i) => (i + 1) + '. ' + item.title + ' (' + item.user + ')').join(' | ')
        : 'Belum ada antrean';
    },

    playNext() {
      if (!global.KaraokeQueue) {
        this.setMusicPlaying(false);
        return;
      }
      global.KaraokeQueue.next();
      this.renderQueue();
      this.setMusicPlaying(Boolean(global.KaraokeQueue.getSnapshot().length));
    }
  };

  global.NicheHiburan = NicheHiburan;
})(window);
