import { CloudflareStreamProvider } from '@/lib/video/cloudflareStream';
import type { VideoProvider } from '@/lib/video/provider';

let activeProvider: VideoProvider | null = null;

export function getVideoProvider(): VideoProvider {
  if (!activeProvider) {
    activeProvider = new CloudflareStreamProvider();
  }
  return activeProvider;
}

/** Test-only hook for swapping a mock/stub provider in unit tests */
export function setVideoProviderForTest(provider: VideoProvider | null): void {
  activeProvider = provider;
}
