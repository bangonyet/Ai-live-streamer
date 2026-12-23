function parseYtResults(data) {
  const sec = data?.contents?.twoColumnSearchResultsRenderer
    ?.primaryContents?.sectionListRenderer?.contents || [];
  const results = [];
  const imgHost = 'https://' + 'i.ytimg' + '.com/vi/';
  for (let i = 0; i < sec.length && results.length < 12; i++) {
    const items = sec[i]?.itemSectionRenderer?.contents || [];
    for (let j = 0; j < items.length && results.length < 12; j++) {
      const v = items[j]?.videoRenderer;
      if (!v || !v.videoId) continue;
      const th = v.thumbnail?.thumbnails || [];
      const thumb = th.length ? th[th.length - 1].url : '';
      results.push({
        videoId: v.videoId,
        title: v.title?.runs?.[0]?.text || 'Tanpa Judul',
        channel: v.ownerText?.runs?.[0]?.text || 'YouTube',
        duration: v.lengthText?.simpleText || 'LIVE',
        thumbnail: thumb || (imgHost + v.videoId + '/mqdefault.jpg')
      });
    }
  }
  return results;
}
export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method tidak diizinkan' });
  }
  const q = String((req.query && req.query.q) || '').trim();
  if (!q) return res.status(400).json({ error: 'Kata kunci wajib diisi.' });
  const ytHost = 'https://' + 'www.youtube' + '.com';
  const url = ytHost + '/results?search_query=' + encodeURIComponent(q);
  try {
    const resp = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
        'Accept-Language': 'id-ID,id;q=0.9,en;q=0.8',
        'Cookie': 'CONSENT=YES+cb.20210328-17-p0.en+FX+111'
      }
    });
    if (!resp.ok) return res.status(resp.status).json({ error: 'HTTP ' + resp.status });
    const html = await resp.text();
    const key = 'var ytInitialData = ';
    const s = html.indexOf(key);
    const e = s !== -1 ? html.indexOf(';</script>', s + key.length) : -1;
    if (s === -1 || e === -1) {
      return res.status(502).json({ error: 'Data pencarian tidak ditemukan.' });
    }
    const data = JSON.parse(html.slice(s + key.length, e));
    return res.status(200).json({ results: parseYtResults(data) });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Server error' });
  }
}
