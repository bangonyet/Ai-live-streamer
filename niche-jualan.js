(function (global) {
  'use strict';

  const NicheJualan = {
    currentProductIdx: 0,

    activate() {
      const ids = {
        boxMateriUmum: 'none', boxMateriJualan: 'block',
        boxFiturEdukasi: 'none', boxFiturHiburan: 'none',
        studioQnaOverlay: 'none', studioKaraokeMini: 'none'
      };
      Object.keys(ids).forEach(id => {
        const el = document.getElementById(id);
        if (el) el.style.display = ids[id];
      });
      const frame = document.getElementById('studioFrame');
      if (frame) frame.style.borderColor = '#34d399';
      if (global.data && global.data.products.length === 0) {
        this.addProductRow();
      }
      this.previewProduct(0);
    },

    addProductRow() {
      if (!global.data) return;
      const no = global.data.products.length + 1;
      const idx = no - 1;
      global.data.products.push({
        no, name: '', script: '', imgUrl: '', link: ''
      });
      const container = document.getElementById('productListContainer');
      if (!container) return;

      const row = document.createElement('div');
      row.id = 'prodRow_' + idx;
      row.style.cssText = [
        'background:rgba(15,23,42,0.85);padding:8px;',
        'border-radius:8px;border:1px solid #334155'
      ].join('');
      row.innerHTML = this._buildRowHtml(idx, no);
      container.appendChild(row);
    },
    _buildRowHtml(idx, no) {
      return [
        '<div style="display:flex;justify-content:space-between;',
        'align-items:center;margin-bottom:5px">',
        '<span style="font-size:11px;color:#fbbf24;font-weight:bold">',
        'Produk Showcase #' + no + '</span>',
        '<label style="font-size:10px;background:#334155;',
        'color:#38bdf8;padding:3px 7px;border-radius:5px;cursor:pointer">',
        '📷 Foto Manual<input type="file" accept="image/*" ',
        'onchange="NicheJualan.setProductPhoto(' + idx + ',this)" ',
        'style="display:none"></label></div>',
        '<div style="display:flex;gap:4px;margin-bottom:5px">',
        '<input type="text" id="prodLink_' + idx + '" ',
        'placeholder="Tempel link produk TikTok..." ',
        'style="flex:1;text-align:left;font-size:10.5px;',
        'padding:6px;margin-bottom:0">',
        '<button type="button" onclick="NicheJualan.fetchLink(' + idx + ')" ',
        'style="padding:0 9px;border-radius:6px;border:none;',
        'background:#0284c7;color:#fff;font-size:10.5px;',
        'font-weight:bold;cursor:pointer">Ambil</button></div>',
        '<div id="prodStat_' + idx + '" style="font-size:10px;',
        'color:#94a3b8;margin-bottom:4px;display:none"></div>',
        '<input type="text" id="prodName_' + idx + '" ',
        'placeholder="Nama Produk (untuk dicari di Showcase)" ',
        'oninput="NicheJualan.onNameInput(' + idx + ',this.value)" ',
        'style="text-align:left;font-size:11px;padding:7px;margin-bottom:5px">',
        '<input type="text" placeholder="Keunggulan / Promo Singkat" ',
        'oninput="data.products[' + idx + '].script=this.value" ',
        'style="text-align:left;font-size:11px;padding:7px;margin-bottom:0">'
      ].join('');
    },

    onNameInput(idx, val) {
      if (!global.data || !global.data.products[idx]) return;
      global.data.products[idx].name = val;
      this.previewProduct(idx);
    },

    async fetchLink(idx) {
      const linkEl = document.getElementById('prodLink_' + idx);
      const stEl = document.getElementById('prodStat_' + idx);
      const url = (linkEl ? linkEl.value : '').trim();
      if (!url) return;
      if (stEl) {
        stEl.style.display = 'block';
        stEl.style.color = '#38bdf8';
        stEl.innerText = '⏳ Mengambil foto & judul produk...';
      }
      try {
        const res = await fetch('/api/product?url=' + encodeURIComponent(url));
        const json = await res.json();
        if (!res.ok || !json.title) throw new Error(json.error || 'Gagal');
        const p = global.data.products[idx];
        p.name = json.title;
        p.imgUrl = json.image || p.imgUrl;
        p.link = url;
        const nameEl = document.getElementById('prodName_' + idx);
        if (nameEl) nameEl.value = json.title;
        if (stEl) {
          stEl.style.color = '#34d399';
          stEl.innerText = '✅ Data produk berhasil diambil!';
        }
        this.previewProduct(idx);
      } catch (e) {
        if (stEl) {
          stEl.style.color = '#fbbf24';
          stEl.innerText = '⚠️ Link diblokir, silakan ketik nama manual.';
        }
      }
    },
    setProductPhoto(idx, inp) {
      const file = inp.files && inp.files[0];
      if (file && global.data && global.data.products[idx]) {
        global.data.products[idx].imgUrl = URL.createObjectURL(file);
        this.previewProduct(idx);
      }
    },

    previewProduct(idx) {
      const prods = global.data ? global.data.products : [];
      if (!prods.length) return;
      const safeIdx = idx % prods.length;
      this.currentProductIdx = safeIdx;
      const p = prods[safeIdx];
      this.showShowcaseCard(p.name || 'Nama Produk', p.imgUrl || '');
    },

    showShowcaseCard(title, imgUrl) {
      const ov = document.getElementById('studioEtalaseOverlay');
      if (!ov) return;
      ov.style.display = 'block';
      const badge = document.getElementById('etalaseBadgeTxt');
      const titleEl = document.getElementById('etalaseTitleTxt');
      const imgEl = document.getElementById('etalaseProdImg');
      if (badge) badge.innerText = '👆 Klik Profil ➔ Buka Showcase ➔ Ketik:';
      if (titleEl) titleEl.innerText = title;
      if (imgEl) {
        if (imgUrl) {
          imgEl.src = imgUrl;
          imgEl.style.display = 'block';
        } else {
          imgEl.style.display = 'none';
        }
      }
      if (global.AvatarStudio && global.AvatarStudio.setActiveProduct) {
        global.AvatarStudio.setActiveProduct(imgUrl || null, 1.0);
      }
    },

    cycleNextProduct() {
      const prods = global.data ? global.data.products : [];
      if (!prods.length) return;
      const nextIdx = (this.currentProductIdx + 1) % prods.length;
      this.previewProduct(nextIdx);
      const p = prods[nextIdx];
      const txt = [
        'Sekarang kita bahas ' + (p.name || 'produk pilihan') + '.',
        'Cara checkout-nya klik profil di pojok kiri atas,',
        'buka Showcase lalu ketik ' + (p.name || 'nama produknya') + '.'
      ].join(' ');
      const sub = document.getElementById('studioSubCaption');
      if (sub) sub.innerText = txt;
      if (typeof global.speakTextSafe === 'function') global.speakTextSafe(txt);
    },
    getNextPitch() {
      const prods = global.data ? global.data.products : [];
      if (!prods.length) {
        return [
          'Mau checkout? Klik foto profil di pojok kiri atas,',
          'buka menu Showcase dan cari produk favorit kalian ya!'
        ].join(' ');
      }
      const idx = this.currentProductIdx % prods.length;
      const p = prods[idx];
      this.previewProduct(idx);
      this.currentProductIdx = idx + 1;
      const nama = p.name || 'produk rekomendasi kami';
      return [
        'Yuk cek ' + nama + '.',
        (p.script || 'Stok promo hari ini terbatas banget.'),
        'Klik profil di pojok kiri atas, buka Showcase,',
        'lalu ketik ' + nama + ' di kolom pencarian ya kak!'
      ].join(' ');
    },

    handleComment(user, msg) {
      const cleanName = String(user || '@penonton').replace('@', '');
      const rawMsg = String(msg || '').trim();
      const prods = global.data ? global.data.products : [];
      const foundIdx = prods.findIndex(p =>
        p.name && rawMsg.toLowerCase().includes(p.name.toLowerCase())
      );

      let reply = '';
      if (foundIdx >= 0) {
        const prod = prods[foundIdx];
        this.previewProduct(foundIdx);
        reply = [
          'Halo kak ' + cleanName + ', untuk ' + prod.name + ',',
          (prod.script || 'ready stok siap kirim kak!'),
          'Langsung klik profil di pojok kiri atas, buka Showcase,',
          'lalu ketik ' + prod.name + ' ya kak!'
        ].join(' ');
      } else {
        const keyword = rawMsg
          .replace(/^(spill|ada|mau|cari|tanya|spillkan|tolong)\s+/i, '')
          .trim() || 'Produk Pilihan';
        this.showShowcaseCard(keyword, '');
        reply = [
          'Halo kak ' + cleanName + ', untuk ' + keyword + ',',
          'silakan klik foto profil di pojok kiri atas,',
          'buka menu Showcase lalu ketik ' + keyword + ' ya kak!'
        ].join(' ');
      }

      const sub = document.getElementById('studioSubCaption');
      if (sub) sub.innerText = reply;
      if (typeof global.speakTextSafe === 'function') {
        global.speakTextSafe(reply);
      }
    }
  };

  global.NicheJualan = NicheJualan;
})(window);
