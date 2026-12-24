function extractYtJson(html) {
  const key = 'ytInitialData = ';
  const idx = html.indexOf(key);
  if (idx === -1) return null;
  const start = html.indexOf('{', idx + key.length);
  if (start === -1) return null;
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < html.length; i++) {
    const ch = html[i];
    if (esc) { esc = false; continue; }
    if (ch === '\\' && inStr) { esc = true; continue; }
    if (ch === '"') { inStr = !inStr; continue; }
    if (inStr) continue;
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) {
        try { return JSON.parse(html.slice(start, i + 1)); }
        catch (e) { return null; }
      }
    }
  }
  return null;
}

function getTxt(obj) {
  if (!obj) return '';
  if (obj.simpleText) return obj.simpleText;
  if (Array.isArray(obj.runs)) return obj.runs.map(r => r.text).join('');
  return '';
}
function parseVideos(data) {
  const out = [];
  const tabs = data?.contents?.twoColumnSearchResultsRenderer
    ?.primaryContents?.sectionListRenderer?.contents || [];
  for (const sec of tabs) {
    const items = sec?.itemSectionRenderer?.contents || [];
    for (const it of items) {
      const v = it?.videoRenderer;
      if (!v || !v.videoId) continue;
      out.push({
        videoId: v.videoId,
        title: getTxt(v.title),
        channel: getTxt(v.ownerText) || 'YouTube',
        duration: getTxt(v.lengthText) || 'Live/Audio',
        thumbnail: 'https://' + 'i.ytimg' + '.com/vi/' + v.videoId + '/mqdefault.jpg'
      });
      if (out.length >= 8) return out;
    }
  }
  return out;
}

async function fetchDirectYt(q) {
  const url = 'https://' + 'www.youtube' + '.com/results?search_query=' + encodeURIComponent(q);
  const res = await fetch(url, {
    headers: {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      'Accept-Language': 'id-ID,id;q=0.9,en;q=0.8',
      'Cookie': 'CONSENT=YES+cb.20210328-17-p0.en+FX+100'
    }
  });
  if (!res.ok) return [];
  const html = await res.text();
  const json = extractYtJson(html);
  return json ? parseVideos(json) : [];
}
async function fetchFallback(q) {
  const host = 'https://' + 'invidious.nerdvpn' + '.de';
  const url = host + '/api/v1/search?type=video&q=' + encodeURIComponent(q);
  const res = await fetch(url);
  if (!res.ok) return [];
  const arr = await res.json();
  if (!Array.isArray(arr)) return [];
  return arr.slice(0, 8).map(v => ({
    videoId: v.videoId,
    title: v.title || '',
    channel: v.author || 'YouTube',
    duration: v.lengthSeconds ? Math.floor(v.lengthSeconds / 60) + ':' +
      String(v.lengthSeconds % 60).padStart(2, '0') : 'Audio',
    thumbnail: 'https://' + 'i.ytimg' + '.com/vi/' + v.videoId + '/mqdefault.jpg'
  }));
}

export default async function handler(req, res) {
  const q = String(req.query?.q || '').trim();
  if (!q) return res.status(400).json({ error: 'Kata kunci kosong' });
  try {
    let results = await fetchDirectYt(q);
    if (!results.length) results = await fetchFallback(q);
    if (!results.length) {
      return res.status(404).json({ error: 'Lagu tidak ditemukan' });
    }
    return res.status(200).json({ results });
  } catch (e) {
    return res.status(500).json({ error: 'Gagal mencari: ' + e.message });
  }
}
