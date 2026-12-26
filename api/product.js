function decodeEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'").replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>').trim();
}

function extractMeta(html, prop) {
  const esc = prop.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const r1 = new RegExp('<meta[^>]+(?:property|name)=["\']' + esc + '["\'][^>]+content=["\']([^"\']+)["\']', 'i');
  const r2 = new RegExp('<meta[^>]+content=["\']([^"\']+)["\'][^>]+(?:property|name)=["\']' + esc + '["\']', 'i');
  const m = html.match(r1) || html.match(r2);
  return m ? m[1] : '';
}

function extractJsonLdDesc(html) {
  const re = /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    try {
      const obj = JSON.parse(m[1]);
      const items = Array.isArray(obj) ? obj : [obj];
      for (const it of items) {
        if (it && it.description) return String(it.description);
      }
    } catch (e) {}
  }
  return '';
}

function titleFromUrl(finalUrl) {
  try {
    const u = new URL(finalUrl);
    const parts = u.pathname.split('/').filter(Boolean);
    const slug = parts.reverse().find(p => p.includes('-') && p.length > 6 && !/^\d+$/.test(p));
    if (!slug) return '';
    return slug.replace(/[-_]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase()).trim();
  } catch (e) { return ''; }
}

function cleanProductTitle(raw) {
  return decodeEntities(raw)
    .replace(/\s*\|\s*(TikTok|Tokopedia).*$/i, '')
    .replace(/\s*-\s*(TikTok Shop|Tokopedia).*$/i, '')
    .replace(/^(Jual|Beli)\s+/i, '')
    .trim();
}

function cleanProductSpecs(rawDesc, title) {
  let txt = decodeEntities(rawDesc)
    .replace(/<[^>]+>/g, ' ')
    .replace(/^(Jual|Beli)\s+/i, '')
    .replace(/\s+di\s+(Tokopedia|TikTok Shop).*$/i, '')
    .replace(/Promo Pengguna Baru.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (title && txt.toLowerCase().startsWith(title.toLowerCase())) {
    txt = txt.slice(title.length).replace(/^[\s.,:-]+/, '').trim();
  }
  if (!txt || /tiktok|tokopedia|security|verify|captcha/i.test(txt)) return '';
  return txt.length > 220 ? txt.slice(0, 217).trim() + '...' : txt;
}
async function fetchMetaWithBot(url) {
  const res = await fetch(url, {
    redirect: 'follow',
    headers: {
      'User-Agent': 'WhatsApp/2.23.20.0',
      'Accept': 'text/html,application/xhtml+xml',
      'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8'
    }
  });
  const finalUrl = res.url || url;
  const html = res.ok ? await res.text() : '';
  const tTag = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  const rawTitle = extractMeta(html, 'og:title') || (tTag ? tTag[1] : '');
  const rawImg = extractMeta(html, 'og:image') || extractMeta(html, 'twitter:image') || '';
  const rawDesc = extractJsonLdDesc(html) || extractMeta(html, 'og:description') || extractMeta(html, 'description') || '';
  return { finalUrl, rawTitle, rawImg, rawDesc };
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const rawUrl = String(req.query.url || '').trim();
  if (!rawUrl || !rawUrl.startsWith('http')) {
    return res.status(400).json({ error: 'URL produk tidak valid' });
  }

  try {
    const { finalUrl, rawTitle, rawImg, rawDesc } = await fetchMetaWithBot(rawUrl);
    let title = cleanProductTitle(rawTitle);
    let image = decodeEntities(rawImg);
    let specs = cleanProductSpecs(rawDesc, title);

    if (!title || /tiktok|tokopedia|security|verify|captcha/i.test(title)) {
      title = titleFromUrl(finalUrl);
    }

    if (!title) {
      const oeUrl = 'https://' + 'www.tiktok' + '.com/oembed?url=' + encodeURIComponent(finalUrl);
      const oeRes = await fetch(oeUrl);
      if (oeRes.ok) {
        const oe = await oeRes.json();
        title = cleanProductTitle(oe.title || '');
        if (!image && oe.thumbnail_url) image = oe.thumbnail_url;
      }
    }

    if (!title) {
      return res.status(404).json({ error: 'Judul produk tidak terbaca' });
    }

    return res.status(200).json({ title, image, specs });
  } catch (err) {
    return res.status(500).json({ error: 'Terjadi kesalahan server' });
  }
}
