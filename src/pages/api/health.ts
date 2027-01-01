import type { NextApiRequest, NextApiResponse } from 'next';

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  return res.status(200).json({
    status: 'ok',
    service: process.env.NEXT_PUBLIC_APP_NAME || 'VidTube',
    phase: 1,
    timestamp: new Date().toISOString(),
  });
}
