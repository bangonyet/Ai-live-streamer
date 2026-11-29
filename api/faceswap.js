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
      const hfRes = await fetch(
        'https://huggingface.co',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${cleanKey}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            inputs: base64Data,
            parameters: { prompt: prompt }
          })
        }
      );

      if (!hfRes.ok) {
        const rawErr = await hfRes.text();
        let serverMsg = rawErr;
        try {
          const parsed = JSON.parse(rawErr);
          serverMsg = parsed.error || parsed.message || rawErr;
        } catch (e) {}
        return res.status(hfRes.status).json({ error: serverMsg });
      }

      const arrayBuf = await hfRes.arrayBuffer();
      const outBase64 = Buffer.from(arrayBuf).toString('base64');
      return res.status(200).json({
        image: `data:image/jpeg;base64,${outBase64}`
      });
    }
    if (cleanKey.startsWith('AIza')) {
      const geminiUrl = `https://googleapis.com{cleanKey}`;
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
          gemData?.error?.message || JSON.stringify(gemData);
        return res.status(gemRes.status).json({ error: serverMsg });
      }

      const parts = gemData?.candidates?.[0]?.content?.parts || [];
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
