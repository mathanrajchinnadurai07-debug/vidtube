export type VideoAssetState = 'pending_upload' | 'processing' | 'ready' | 'failed';

export interface DirectUploadRequest {
  maxDurationSeconds: number;
  creatorId: string;
  requireSignedUrls: boolean;
  meta: Record<string, string>;
}

export interface DirectUploadResult {
  providerAssetId: string;
  uploadUrl: string;
  expiresAt: string;
}

export interface VideoAssetStatus {
  state: VideoAssetState;
  durationSeconds?: number;
  playbackHlsUrl?: string;
  defaultThumbnailUrl?: string;
  errorReason?: string;
}

/**
 * Thin video storage, encoding & HLS streaming interface.
 * Swapping Cloudflare Stream for Mux, AWS MediaConvert+CloudFront, or self-hosted
 * FFmpeg+R2 requires implementing this interface and switching getVideoProvider().
 */
export interface VideoProvider {
  readonly name: string;

  createDirectUpload(input: DirectUploadRequest): Promise<DirectUploadResult>;

  getAssetStatus(providerAssetId: string): Promise<VideoAssetStatus>;

  updateAssetAccess(
    providerAssetId: string,
    opts: { requireSignedUrls: boolean }
  ): Promise<void>;

  getPublicPlaybackUrl(providerAssetId: string): string;
  getPublicThumbnailUrl(providerAssetId: string): string;

  /** Locally signed short-lived playback URL (no per-play provider API round-trip) */
  getSignedPlaybackUrl(providerAssetId: string, ttlSeconds: number): string;
  getSignedThumbnailUrl(providerAssetId: string, ttlSeconds: number): string;

  deleteAsset(providerAssetId: string): Promise<void>;

  /** Raw-body HMAC verification with replay window and constant-time comparison */
  verifyWebhook(rawBody: Buffer, signatureHeader: string): boolean;
}
