export const config = {
  api: { bodyParser: { sizeLimit: '10mb' } }
};

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method tidak diizinkan' });
  }

  const { userKey, imageBase64, prompt } = req.body || {};

  if (!userKey || typeof userKey !== 'string') {
    return res.status(400).json({
      error: 'API Key / Token BYOK wajib diisi sebelum memproses.'
    });
  }

  if (!imageBase64) {
    return res.status(400).json({ error: 'Data foto wajah kosong.' });
  }

  const cleanKey = userKey.trim();
  const base64Data = imageBase64.replace(/^data:image\/\w+;base64,/, '');

  try {
    if (cleanKey.startsWith('hf_')) {
      const hfUrl =
        'https://huggingface.co';
      const hfRes = await fetch(hfUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cleanKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          prompt: prompt,
          image_url: `data:image/jpeg;base64,${base64Data}`
        })
      });

      if (!hfRes.ok) {
        const rawErr = await hfRes.text();
        let serverMsg = rawErr;
        try {
          const parsed = JSON.parse(rawErr);
          serverMsg = parsed.error || parsed.message || rawErr;
        } catch (e) {}
        return res.status(hfRes.status).json({ error: serverMsg });
      }
      const hfJson = await hfRes.json();
      const firstImg = Array.isArray(hfJson.images) ? hfJson.images[0] : null;
      const outUrl = (firstImg && firstImg.url) || hfJson.url;

      if (!outUrl) {
        return res.status(502).json({
          error: 'Hugging Face tidak mengembalikan URL gambar.'
        });
      }

      const imgFetch = await fetch(outUrl);
      const buf = await imgFetch.arrayBuffer();
      const b64 = Buffer.from(buf).toString('base64');
      return res.status(200).json({
        image: `data:image/jpeg;base64,${b64}`
      });
    }

    if (cleanKey.startsWith('AIza')) {
      const baseHost = 'https://googleapis.com';
      const modelPath = '/v1beta/models/gemini-2.0-flash-exp-image-generation:generateContent';
      const geminiUrl = `${baseHost}${modelPath}?key=${cleanKey}`;
      const gemRes = await fetch(geminiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                {
                  inlineData: {
                    mimeType: 'image/jpeg',
                    data: base64Data
                  }
                }
              ]
            }
          ],
          generationConfig: {
            responseModalities: ['IMAGE']
          }
        })
      });
      const gemData = await gemRes.json();

      if (!gemRes.ok) {
        const serverMsg =
          (gemData.error && gemData.error.message) || JSON.stringify(gemData);
        return res.status(gemRes.status).json({ error: serverMsg });
      }

      const candidates = gemData.candidates || [];
      const firstCand = candidates[0] || {};
      const content = firstCand.content || {};
      const parts = content.parts || [];
      const imgPart = parts.find((p) => p.inlineData && p.inlineData.data);

      if (!imgPart) {
        return res.status(502).json({
          error: 'Server Gemini tidak mengembalikan gambar.'
        });
      }

      const mime = imgPart.inlineData.mimeType || 'image/jpeg';
      return res.status(200).json({
        image: `data:${mime};base64,${imgPart.inlineData.data}`
      });
    }

    return res.status(400).json({
      error: 'Format Token tidak dikenal. Gunakan hf_... atau AIza...'
    });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'Server error' });
  }
}
