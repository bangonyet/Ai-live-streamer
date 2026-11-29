export const config = {
  api: { bodyParser: { sizeLimit: '10mb' } }
};

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { sourceImage, targetImage } = req.body;
    if (!sourceImage || !targetImage) {
      return res.status(400).json({ error: 'Gambar kurang lengkap' });
    }

    const hfToken = process.env.HF_TOKEN || '';
    const headers = { 'Content-Type': 'application/json' };
    if (hfToken) headers['Authorization'] = 'Bearer ' + hfToken;

    const spaces = [
      'https://' + 'dentro-face-swap.hf.space/call/predict',
      'https://' + 'tonyassi-face-swap.hf.space/call/predict',
      'https://' + 'felixrosberg-face-swap.hf.space/call/predict'
    ];

    for (const url of spaces) {
      try {
        const initRes = await fetch(url, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            data: [
              { url: sourceImage },
              { url: targetImage }
            ]
          })
        });

        if (!initRes.ok) continue;
        const { event_id } = await initRes.json();
        if (!event_id) continue;

        const streamRes = await fetch(url + '/' + event_id, { headers });
        const text = await streamRes.text();
        const lines = text.split('\n');
        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const parsed = JSON.parse(line.slice(6));
            const out = Array.isArray(parsed) ? parsed.at(0) : null;
            const outUrl = out && out.url ? out.url : (typeof out === 'string' ? out : null);
            if (outUrl) {
              return res.status(200).json({ ok: true, url: outUrl });
            }
          }
        }
      } catch (e) {
        continue;
      }
    }

    return res.status(503).json({ ok: false, error: 'Semua antrean AI gratis penuh' });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
}
