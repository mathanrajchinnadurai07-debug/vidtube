import crypto from 'crypto';
import type {
  DirectUploadRequest,
  DirectUploadResult,
  VideoAssetStatus,
  VideoProvider,
} from '@/lib/video/provider';

const WEBHOOK_REPLAY_WINDOW_SECONDS = 300; // +/- 5 minutes

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

export class CloudflareStreamProvider implements VideoProvider {
  readonly name = 'cloudflare_stream';

  private requireEnv(name: string): string {
    const val = process.env[name];
    if (!val) {
      throw new Error(`Cloudflare Stream is not configured: missing ${name}`);
    }
    return val;
  }

  private get accountId(): string {
    return this.requireEnv('CLOUDFLARE_ACCOUNT_ID');
  }

  private get apiToken(): string {
    return this.requireEnv('CLOUDFLARE_STREAM_API_TOKEN');
  }

  private get customerSubdomain(): string {
    return this.requireEnv('CLOUDFLARE_STREAM_CUSTOMER_SUBDOMAIN').replace(/^https?:\/\//, '').replace(/\/$/, '');
  }

  private get apiBase(): string {
    return `https://api.cloudflare.com/client/v4/accounts/${this.accountId}/stream`;
  }

  async createDirectUpload(input: DirectUploadRequest): Promise<DirectUploadResult> {
    const expiry = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    // Cloudflare Stream TUS Direct Creator Upload uses Upload-Metadata header
    const metadataPairs: string[] = [
      `maxDurationSeconds ${Buffer.from(String(input.maxDurationSeconds)).toString('base64')}`,
      `expiry ${Buffer.from(expiry).toString('base64')}`,
      `creator ${Buffer.from(input.creatorId).toString('base64')}`,
    ];
    if (input.requireSignedUrls) {
      metadataPairs.push('requiresignedurls');
    }
    for (const [k, v] of Object.entries(input.meta)) {
      metadataPairs.push(`${k} ${Buffer.from(v).toString('base64')}`);
    }

    const res = await fetch(`${this.apiBase}?direct_user=true`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiToken}`,
        'Tus-Resumable': '1.0.0',
        'Upload-Length': String(input.meta.uploadLength || 0),
        'Upload-Metadata': metadataPairs.join(','),
      },
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Cloudflare Stream direct upload failed (${res.status}): ${text.slice(0, 300)}`);
    }

    const uploadUrl = res.headers.get('location');
    const providerAssetId = res.headers.get('stream-media-id');

    if (!uploadUrl || !providerAssetId) {
      throw new Error('Cloudflare Stream response missing location or stream-media-id header');
    }

    return {
      providerAssetId,
      uploadUrl,
      expiresAt: expiry,
    };
  }

  async getAssetStatus(providerAssetId: string): Promise<VideoAssetStatus> {
    const res = await fetch(`${this.apiBase}/${encodeURIComponent(providerAssetId)}`, {
      headers: { Authorization: `Bearer ${this.apiToken}` },
    });

    if (!res.ok) {
      throw new Error(`Cloudflare Stream status check failed (${res.status})`);
    }

    const json = (await res.json()) as {
      result?: {
        readyToStream?: boolean;
        duration?: number;
        thumbnail?: string;
        playback?: { hls?: string };
        status?: { state?: string; errorReasonText?: string };
      };
    };

    const asset = json.result;
    const rawState = asset?.status?.state;

    if (asset?.readyToStream || rawState === 'ready') {
      return {
        state: 'ready',
        durationSeconds: asset?.duration ? Math.round(asset.duration) : undefined,
        playbackHlsUrl: asset?.playback?.hls || this.getPublicPlaybackUrl(providerAssetId),
        defaultThumbnailUrl: asset?.thumbnail || this.getPublicThumbnailUrl(providerAssetId),
      };
    }

    if (rawState === 'error') {
      return {
        state: 'failed',
        errorReason: asset?.status?.errorReasonText || 'Encoding failed',
      };
    }

    if (rawState === 'pendingupload') {
      return { state: 'pending_upload' };
    }

    return { state: 'processing' };
  }

  async updateAssetAccess(
    providerAssetId: string,
    opts: { requireSignedUrls: boolean }
  ): Promise<void> {
    const res = await fetch(`${this.apiBase}/${encodeURIComponent(providerAssetId)}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.apiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        requireSignedURLs: opts.requireSignedUrls,
      }),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`Failed to update Cloudflare Stream access (${res.status}): ${text.slice(0, 200)}`);
    }
  }

  getPublicPlaybackUrl(providerAssetId: string): string {
    return `https://${this.customerSubdomain}/${encodeURIComponent(providerAssetId)}/manifest/video.m3u8`;
  }

  getPublicThumbnailUrl(providerAssetId: string): string {
    return `https://${this.customerSubdomain}/${encodeURIComponent(providerAssetId)}/thumbnails/thumbnail.jpg`;
  }

  /**
   * Mints a Cloudflare Stream RS256 signed JWT locally using the Stream Signing Key.
   * Zero per-play network latency and zero Cloudflare API rate-limit pressure.
   */
  signAssetToken(providerAssetId: string, ttlSeconds: number): string {
    const keyId = this.requireEnv('CLOUDFLARE_STREAM_SIGNING_KEY_ID');
    const pemRaw = this.requireEnv('CLOUDFLARE_STREAM_SIGNING_KEY_PEM').replace(/\\n/g, '\n');

    const header = { alg: 'RS256', kid: keyId };
    const now = Math.floor(Date.now() / 1000);
    const payload = {
      sub: providerAssetId,
      kid: keyId,
      exp: now + ttlSeconds,
      nbf: now - 30,
      accessRules: [{ type: 'any', action: 'allow' }],
    };

    const signingInput = `${base64UrlEncode(JSON.stringify(header))}.${base64UrlEncode(
      JSON.stringify(payload)
    )}`;

    const signer = crypto.createSign('RSA-SHA256');
    signer.update(signingInput);
    signer.end();
    const signature = signer.sign(pemRaw);

    return `${signingInput}.${base64UrlEncode(signature)}`;
  }

  getSignedPlaybackUrl(providerAssetId: string, ttlSeconds: number): string {
    const token = this.signAssetToken(providerAssetId, ttlSeconds);
    return `https://${this.customerSubdomain}/${token}/manifest/video.m3u8`;
  }

  getSignedThumbnailUrl(providerAssetId: string, ttlSeconds: number): string {
    const token = this.signAssetToken(providerAssetId, ttlSeconds);
    return `https://${this.customerSubdomain}/${token}/thumbnails/thumbnail.jpg`;
  }

  async deleteAsset(providerAssetId: string): Promise<void> {
    const res = await fetch(`${this.apiBase}/${encodeURIComponent(providerAssetId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${this.apiToken}` },
    });
    if (!res.ok && res.status !== 404) {
      throw new Error(`Failed to delete Cloudflare Stream asset (${res.status})`);
    }
  }

  /**
   * Verifies Cloudflare Stream Webhook-Signature header:
   * Format: "time=<unix_ts>,sig1=<hex_hmac_sha256>"
   * Message: "<time>.<rawBody>"
   */
  verifyWebhook(rawBody: Buffer, signatureHeader: string): boolean {
    const secret = process.env.CLOUDFLARE_STREAM_WEBHOOK_SECRET;
    if (!secret || !signatureHeader) return false;

    const parts = Object.fromEntries(
      signatureHeader.split(',').map((part) => {
        const [k, ...rest] = part.trim().split('=');
        return [k, rest.join('=')];
      })
    );

    const timestampStr = parts.time;
    const providedSig = parts.sig1;
    if (!timestampStr || !providedSig) return false;

    const timestamp = Number(timestampStr);
    if (!Number.isFinite(timestamp)) return false;

    const nowSeconds = Math.floor(Date.now() / 1000);
    if (Math.abs(nowSeconds - timestamp) > WEBHOOK_REPLAY_WINDOW_SECONDS) {
      return false;
    }

    const expectedHex = crypto
      .createHmac('sha256', secret)
      .update(`${timestampStr}.`)
      .update(rawBody)
      .digest('hex');

    const a = Buffer.from(providedSig, 'hex');
    const b = Buffer.from(expectedHex, 'hex');
    if (a.length !== b.length || a.length === 0) return false;

    return crypto.timingSafeEqual(a, b);
  }
}

let cachedProvider: VideoProvider | null = null;

export function getVideoProvider(): VideoProvider {
  if (!cachedProvider) {
    cachedProvider = new CloudflareStreamProvider();
  }
  return cachedProvider;
}
