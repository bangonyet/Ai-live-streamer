export const config = {
  api: { bodyParser: { sizeLimit: '10mb' } }
};

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method tidak diizinkan' });
  }
  const { userKey, imageBase64, prompt, hfUrl } = req.body || {};
  if (!userKey || typeof userKey !== 'string') {
    return res.status(400).json({ error: 'API Key BYOK wajib diisi.' });
  }
  if (!imageBase64) {
    return res.status(400).json({ error: 'Data foto wajah kosong.' });
  }
  const cleanKey = userKey.trim();
  const base64Data = imageBase64.replace(/^data:image\/\w+;base64,/, '');
  const hfPrefix = 'https://' + 'router.huggingface.co/';

  try {
    if (cleanKey.startsWith('hf_')) {
      if (!hfUrl || !hfUrl.trim().startsWith(hfPrefix)) {
        return res.status(400).json({
          error: 'HF Free butuh URL aktif ' + hfPrefix + '... atau gunakan Gemini API Key (AIza...).'
        });
      }
      const hfRes = await fetch(hfUrl.trim(), {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + cleanKey,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          prompt: prompt,
          image_url: 'data:image/jpeg;base64,' + base64Data,
          width: 768,
          height: 1344
        })
      });
      if (!hfRes.ok) {
        const rawErr = await hfRes.text();
        return res.status(hfRes.status).json({ error: rawErr });
      }
      const ct = hfRes.headers.get('content-type') || '';
      if (ct.includes('image/')) {
        const buf = await hfRes.arrayBuffer();
        const b64 = Buffer.from(buf).toString('base64');
        return res.status(200).json({ image: 'data:' + ct + ';base64,' + b64 });
      }
      const hfJson = await hfRes.json();
      const outUrl = hfJson?.images?.[0]?.url || hfJson?.url;
      if (!outUrl) {
        return res.status(502).json({ error: 'HF tidak mengembalikan gambar.' });
      }
      const imgFetch = await fetch(outUrl);
      const buf = await imgFetch.arrayBuffer();
      return res.status(200).json({
        image: 'data:image/jpeg;base64,' + Buffer.from(buf).toString('base64')
      });
    }
    if (cleanKey.startsWith('AIza')) {
      const gemHost = 'https://' + 'https://googleapis.com';
      const gemPath = '/v1beta/models/gemini-2.5-flash-image:generateContent';
      const gemRes = await fetch(gemHost + gemPath + '?key=' + cleanKey, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{
            parts: [
              { text: prompt },
              { inlineData: { mimeType: 'image/jpeg', data: base64Data } }
            ]
          }],
          generationConfig: {
            responseModalities: ['TEXT', 'IMAGE'],
            imageConfig: { aspectRatio: '9:16' }
          }
        })
      });
      const gemData = await gemRes.json().catch(() => ({}));
      if (!gemRes.ok) {
        const msg = gemData?.error?.message || ('HTTP ' + gemRes.status);
        return res.status(gemRes.status).json({ error: msg });
      }
      const parts = gemData?.candidates?.[0]?.content?.parts || [];
      const imgPart = parts.find((p) => p.inlineData && p.inlineData.data);
      if (!imgPart) {
        const txtPart = parts.find((p) => p.text)?.text || '';
        return res.status(502).json({
          error: txtPart || 'Gemini tidak mengembalikan data gambar.'
        });
      }
      const mime = imgPart.inlineData.mimeType || 'image/jpeg';
      return res.status(200).json({
        image: 'data:' + mime + ';base64,' + imgPart.inlineData.data
      });
    }
    return res.status(400).json({
      error: 'Format key harus AIza... (Gemini) atau hf_... (Hugging Face).'
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Server error' });
  }
}
