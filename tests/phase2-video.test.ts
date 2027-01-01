import crypto from 'crypto';
import { describe, expect, it } from 'vitest';
import { CloudflareStreamProvider } from '@/lib/video/cloudflareStream';
import { canTransitionStatus } from '@/pages/api/webhooks/video';
import {
  createUploadUrlSchema,
  MAX_VIDEO_SIZE_BYTES,
  thumbnailUploadSchema,
} from '@/lib/security/schemas';

describe('Phase 2 Video Pipeline & Security', () => {
  it('verifies Cloudflare Stream HMAC webhooks with replay protection', () => {
    const secret = 'test_webhook_secret_32bytes_long!';
    process.env.CLOUDFLARE_STREAM_WEBHOOK_SECRET = secret;

    const provider = new CloudflareStreamProvider();
    const rawBody = Buffer.from(JSON.stringify({ uid: 'asset_123', readyToStream: true }));
    const now = Math.floor(Date.now() / 1000);

    const makeSig = (ts: number, body: Buffer) => {
      const hex = crypto
        .createHmac('sha256', secret)
        .update(`${ts}.`)
        .update(body)
        .digest('hex');
      return `time=${ts},sig1=${hex}`;
    };

    // Valid signature
    expect(provider.verifyWebhook(rawBody, makeSig(now, rawBody))).toBe(true);

    // Tampered body rejected
    const tampered = Buffer.from(JSON.stringify({ uid: 'asset_999', readyToStream: true }));
    expect(provider.verifyWebhook(tampered, makeSig(now, rawBody))).toBe(false);

    // Replayed timestamp (> 5 min old) rejected
    expect(provider.verifyWebhook(rawBody, makeSig(now - 400, rawBody))).toBe(false);

    // Missing / malformed header rejected
    expect(provider.verifyWebhook(rawBody, '')).toBe(false);
    expect(provider.verifyWebhook(rawBody, 'invalid')).toBe(false);
  });

  it('mints locally verifiable RS256 signed playback URLs', () => {
    const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
      modulusLength: 2048,
      publicKeyEncoding: { type: 'spki', format: 'pem' },
      privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    });

    process.env.CLOUDFLARE_STREAM_SIGNING_KEY_ID = 'kid_test_01';
    process.env.CLOUDFLARE_STREAM_SIGNING_KEY_PEM = privateKey;
    process.env.CLOUDFLARE_STREAM_CUSTOMER_SUBDOMAIN = 'customer-test.cloudflarestream.com';

    const provider = new CloudflareStreamProvider();
    const url = provider.getSignedPlaybackUrl('asset_private_1', 3600);
    expect(url).toMatch(/^https:\/\/customer-test\.cloudflarestream\.com\/[^/]+\/manifest\/video\.m3u8$/);

    const token = url.split('/')[3];
    const [headerB64, payloadB64, sigB64] = token.split('.');
    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const sigBuf = Buffer.from(sigB64.replace(/-/g, '+').replace(/_/g, '/'), 'base64');
    expect(verifier.verify(publicKey, sigBuf)).toBe(true);

    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    expect(payload.sub).toBe('asset_private_1');
    expect(payload.kid).toBe('kid_test_01');
  });

  it('enforces monotonic video status transitions', () => {
    expect(canTransitionStatus('pending_upload', 'processing')).toBe(true);
    expect(canTransitionStatus('processing', 'ready')).toBe(true);
    expect(canTransitionStatus('ready', 'processing')).toBe(false);
    expect(canTransitionStatus('removed', 'ready')).toBe(false);
    expect(canTransitionStatus('removed', 'processing')).toBe(false);
  });

  it('validates upload MIME types and file size limits strictly', () => {
    expect(
      createUploadUrlSchema.safeParse({
        title: 'Demo Video',
        file_size: 1024 * 1024,
        mime_type: 'video/mp4',
        visibility: 'private',
      }).success
    ).toBe(true);

    // Reject executable / HTML MIME types
    expect(
      createUploadUrlSchema.safeParse({
        title: 'Bad',
        file_size: 1024,
        mime_type: 'text/html',
      }).success
    ).toBe(false);

    // Reject oversized video (> 2 GB)
    expect(
      createUploadUrlSchema.safeParse({
        title: 'Huge',
        file_size: MAX_VIDEO_SIZE_BYTES + 1,
        mime_type: 'video/mp4',
      }).success
    ).toBe(false);

    // Reject SVG thumbnails (XSS vector) & oversized thumbnails
    expect(
      thumbnailUploadSchema.safeParse({ mime_type: 'image/svg+xml', file_size: 1024 }).success
    ).toBe(false);
    expect(
      thumbnailUploadSchema.safeParse({ mime_type: 'image/webp', file_size: 1024 * 100 }).success
    ).toBe(true);
  });
});
