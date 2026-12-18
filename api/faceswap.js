export const config = {
  api: { bodyParser: { sizeLimit: '10mb' } }
};

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method tidak diizinkan' });
  }
  const { userKey, imageBase64, prompt } = req.body || {};
  if (!userKey || typeof userKey !== 'string') {
    return res.status(400).json({ error: 'Gemini API Key wajib diisi.' });
  }
  if (!imageBase64) {
    return res.status(400).json({ error: 'Data foto wajah kosong.' });
  }
  const cleanKey = userKey.trim();
  if (!cleanKey.startsWith('AIza')) {
    return res.status(400).json({
      error: 'Format key tidak valid. Gunakan Gemini API Key yang diawali AIza...'
    });
  }
  const base64Data = imageBase64.replace(/^data:image\/\w+;base64,/, '');
  const gemHost = 'https://' + 'generativelanguage.' + 'googleapis.com';
  const gemPath = '/v1beta/models/gemini-2.5-flash-image:generateContent';

  try {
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
          responseModalities: ['TEXT', 'IMAGE']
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
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Server error' });
  }
}
