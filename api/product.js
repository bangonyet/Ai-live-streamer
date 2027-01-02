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

function isAllowedProductUrl(url) {
  const host = url.hostname.toLowerCase();
  return url.protocol === 'https:' && !url.port && !url.username && !url.password && (
    host === 'tokopedia.link'
    || host === 'tokopedia.com'
    || host.endsWith('.tokopedia.com')
    || host === 'tiktok.com'
    || host.endsWith('.tiktok.com')
  );
}

async function readBodyText(response, maxBytes) {
  const contentLength = Number(response.headers.get('content-length') || 0);
  if (contentLength > maxBytes) throw new Error('Product page is too large');
  if (!response.body) return '';
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new Error('Product page is too large');
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  chunks.forEach((chunk) => {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  });
  return new TextDecoder().decode(bytes);
}

async function fetchMetaWithBot(inputUrl) {
  let target = new URL(inputUrl);
  let res;
  let html = '';
  for (let redirects = 0; ; redirects++) {
    if (!isAllowedProductUrl(target)) throw new Error('Product URL host is not allowed');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      res = await fetch(target, {
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'WhatsApp/2.23.20.0',
          'Accept': 'text/html,application/xhtml+xml',
          'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8'
        }
      });
      if (res.status >= 300 && res.status < 400) {
        const location = res.headers.get('location');
        if (!location || redirects >= 4) throw new Error('Too many product URL redirects');
        target = new URL(location, target);
        if (res.body) await res.body.cancel();
        continue;
      }
      if (res.ok) html = await readBodyText(res, 2 * 1024 * 1024);
    } finally {
      clearTimeout(timeout);
    }
    break;
  }

  const finalUrl = target.toString();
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

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET, OPTIONS');
    return res.status(405).json({ error: 'Metode tidak diizinkan' });
  }
  const rawUrl = typeof req.query?.url === 'string' ? req.query.url.trim() : '';
  let productUrl;
  try { productUrl = new URL(rawUrl); }
  catch (error) {
    return res.status(400).json({ error: 'URL produk tidak valid' });
  }
  if (!isAllowedProductUrl(productUrl)) {
    return res.status(400).json({ error: 'Gunakan tautan produk TikTok atau Tokopedia yang aman' });
  }

  try {
    const { finalUrl, rawTitle, rawImg, rawDesc } = await fetchMetaWithBot(productUrl.toString());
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
