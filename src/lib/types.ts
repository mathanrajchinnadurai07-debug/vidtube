export type UserRole = 'viewer' | 'creator' | 'moderator' | 'admin';
export type UserStatus = 'active' | 'suspended' | 'banned';
export type Locale = 'en' | 'ta';
export type ThemeMode = 'light' | 'dark' | 'system';

export interface UserProfile {
  id: string;
  email: string | null;
  phone: string | null;
  display_name: string;
  avatar_url: string | null;
  role: UserRole;
  locale: Locale;
  theme: ThemeMode;
  low_data_mode: boolean;
  status: UserStatus;
  suspended_until: string | null;
  created_at: string;
  updated_at: string;
}

export interface Channel {
  id: string;
  owner_id: string;
  handle: string;
  name: string;
  description: string;
  banner_url: string | null;
  avatar_url: string | null;
  subscriber_count: number;
  video_count: number;
  created_at: string;
  updated_at: string;
}

export interface ApiErrorResponse {
  error: string;
  code?: string;
  details?: unknown;
}

export type VideoStatus = 'pending_upload' | 'processing' | 'ready' | 'failed' | 'removed';
export type VideoVisibility = 'public' | 'unlisted' | 'private';
export type VideoCategory =
  | 'general'
  | 'education'
  | 'music'
  | 'gaming'
  | 'tech'
  | 'news'
  | 'sports'
  | 'entertainment'
  | 'lifestyle';

export interface VideoRecord {
  id: string;
  channel_id: string;
  owner_id: string;
  provider_asset_id: string | null;
  status: VideoStatus;
  visibility: VideoVisibility;
  title: string;
  description: string;
  category: VideoCategory;
  tags: string[];
  language: string;
  duration_seconds: number | null;
  thumbnail_url: string | null;
  is_age_restricted: boolean;
  view_count: number;
  like_count: number;
  dislike_count: number;
  comment_count: number;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface VideoWatchPayload {
  id: string;
  status: VideoStatus;
  visibility: VideoVisibility;
  title: string;
  description: string;
  category: VideoCategory;
  tags: string[];
  language: string;
  duration_seconds: number | null;
  thumbnail_url: string | null;
  is_age_restricted: boolean;
  view_count: number;
  like_count: number;
  dislike_count: number;
  comment_count: number;
  published_at: string | null;
  created_at: string;
  is_owner: boolean;
  playback_hls_url: string | null;
  channel: Pick<
    Channel,
    'id' | 'handle' | 'name' | 'avatar_url' | 'subscriber_count'
  >;
}

export interface VideoFeedItem {
  id: string;
  title: string;
  category: VideoCategory;
  duration_seconds: number | null;
  thumbnail_url: string | null;
  view_count: number;
  published_at: string | null;
  created_at?: string;
  channel: {
    id: string;
    handle: string;
    name: string;
    avatar_url: string | null;
  };
}

export interface WatchHistoryItem {
  video_id: string;
  last_position_seconds: number;
  watch_duration_seconds: number;
  completed: boolean;
  watched_at: string;
  video: VideoFeedItem;
}

export interface PlaylistRecord {
  id: string;
  owner_id: string;
  title: string;
  description: string;
  visibility: VideoVisibility;
  is_watch_later: boolean;
  created_at: string;
  updated_at: string;
  item_count?: number;
}
