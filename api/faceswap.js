export const config = {
  api: { bodyParser: { sizeLimit: '10mb' } }
};

function dataUrlToBlob(dataUrl) {
  const [header, base64] = dataUrl.split(',');
  const mime = header.match(/:(.*?);/)?.[1] || 'image/jpeg';
  const binary = Buffer.from(base64, 'base64');
  return new Blob([binary], { type: mime });
}

async function uploadToGradio(spaceBaseUrl, imageInput, filename, headers) {
  if (!imageInput.startsWith('data:')) return { url: imageInput };
  const form = new FormData();
  form.append('files', dataUrlToBlob(imageInput), filename);
  const upHeaders = { ...headers };
  delete upHeaders['Content-Type'];

  const upRes = await fetch(`${spaceBaseUrl}/upload`, {
    method: 'POST',
    headers: upHeaders,
    body: form
  });
  if (!upRes.ok) throw new Error('Upload gagal');
  const uploadedPaths = await upRes.json();
  const path = Array.isArray(uploadedPaths) ? uploadedPaths[0] : null;
  if (!path) throw new Error('Path kosong');

  return {
    path,
    url: `${spaceBaseUrl}/file=${path}`,
    orig_name: filename,
    meta: { _type: 'gradio.FileData' }
  };
}
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }
  try {
    const { sourceImage, targetImage } = req.body;
    if (!sourceImage || !targetImage) {
      return res.status(400).json({ ok: false, error: 'Gambar kosong' });
    }
    const hfToken = process.env.HF_TOKEN || '';
    const headers = { 'Content-Type': 'application/json' };
    if (hfToken) headers['Authorization'] = 'Bearer ' + hfToken;

    const spaces = [
      { base: 'https://hf.space', endpoint: '/call/predict' },
      { base: 'https://hf.space', endpoint: '/call/predict' },
      { base: 'https://hf.space', endpoint: '/call/predict' }
    ];

    for (const sp of spaces) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 18000);
      try {
        const srcFile = await uploadToGradio(sp.base, sourceImage, 'source.jpg', headers);
        const dstFile = await uploadToGradio(sp.base, targetImage, 'target.jpg', headers);
        const initRes = await fetch(`${sp.base}${sp.endpoint}`, {
          method: 'POST',
          headers,
          signal: ctrl.signal,
          body: JSON.stringify({ data: [srcFile, dstFile] })
        });
        if (!initRes.ok) { clearTimeout(timer); continue; }
        const { event_id } = await initRes.json();
        if (!event_id) { clearTimeout(timer); continue; }

        const streamRes = await fetch(`${sp.base}${sp.endpoint}/${event_id}`, {
          headers,
          signal: ctrl.signal
        });
        const text = await streamRes.text();
        clearTimeout(timer);

        for (const line of text.split('\n')) {
          if (!line.startsWith('data: ')) continue;
          const parsed = JSON.parse(line.slice(6));
          const out = Array.isArray(parsed) ? parsed[0] : null;
          const outUrl = out?.url || (typeof out === 'string' ? out : null);
          if (outUrl) {
            const imgRes = await fetch(outUrl);
            const arrBuf = await imgRes.arrayBuffer();
            const b64 = `data:image/jpeg;base64,${Buffer.from(arrBuf).toString('base64')}`;
            return res.status(200).json({ ok: true, image: b64 });
          }
        }
      } catch (e) { clearTimeout(timer); continue; }
    }
    return res.status(503).json({ ok: false, error: 'Server AI sibuk, coba ulang.' });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
}
