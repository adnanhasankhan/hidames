// Vercel Serverless Function for SDXS (IDKiro/sdxs-512-dreamshaper)
// Set HF_TOKEN in Vercel -> Project Settings -> Environment Variables.
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const hfToken = process.env.HF_TOKEN;
  if (!hfToken) {
    return res.status(501).json({
      error: 'HF_TOKEN is not configured in Vercel Environment Variables.'
    });
  }

  const prompt = (req.body && req.body.prompt ? String(req.body.prompt) : '').trim();
  if (!prompt) {
    return res.status(400).json({ error: 'Prompt is required' });
  }

  const payload = JSON.stringify({
    inputs: prompt,
    parameters: {
      num_inference_steps: 1,
      guidance_scale: 0
    },
    options: {
      wait_for_model: true
    }
  });

  const endpoints = [
    'https://router.huggingface.co/hf-inference/models/IDKiro/sdxs-512-dreamshaper',
    'https://api-inference.huggingface.co/models/IDKiro/sdxs-512-dreamshaper'
  ];

  let lastStatus = 500;
  let lastError = 'SDXS generation failed';

  for (const url of endpoints) {
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${hfToken}`,
          'Content-Type': 'application/json'
        },
        body: payload
      });

      if (response.ok) {
        const buffer = Buffer.from(await response.arrayBuffer());
        res.setHeader('Content-Type', response.headers.get('content-type') || 'image/png');
        res.setHeader('Cache-Control', 'no-store');
        return res.status(200).send(buffer);
      }

      lastStatus = response.status;
      lastError = await response.text();
    } catch (err) {
      lastError = err.message || lastError;
    }
  }

  return res.status(lastStatus).json({ error: lastError });
}
