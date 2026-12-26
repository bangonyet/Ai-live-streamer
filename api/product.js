export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const rawUrl = String(req.query.url || '').trim();
  if (!rawUrl || !rawUrl.startsWith('http')) {
    return res.status(400).json({ error: 'URL produk tidak valid' });
  }

  try {
    const ua = [
      'Mozilla/5.0 (Linux; Android 13; SM-G991B)',
      'AppleWebKit/537.36 (KHTML, like Gecko)',
      'Chrome/122.0.0.0 Mobile Safari/537.36'
    ].join(' ');

    const response = await fetch(rawUrl, {
      redirect: 'follow',
      headers: {
        'User-Agent': ua,
        'Accept': 'text/html,application/xhtml+xml',
        'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8'
      }
    });

    if (!response.ok) {
      return res.status(502).json({ error: 'Gagal membuka tautan' });
    }

    const html = await response.text();
    const title = extractMeta(html, 'og:title') || extractTitleTag(html);
    const image = extractMeta(html, 'og:image') || '';

    if (!title) {
      return res.status(404).json({ error: 'Judul produk tidak terbaca' });
    }

    const cleanTitle = decodeEntities(title)
      .replace(/\s*\|\s*TikTok.*$/i, '')
      .replace(/\s*-\s*TikTok Shop.*$/i, '')
      .trim();

    return res.status(200).json({
      title: cleanTitle,
      image: decodeEntities(image)
    });
  } catch (err) {
    return res.status(500).json({ error: 'Terjadi kesalahan server' });
  }
}
