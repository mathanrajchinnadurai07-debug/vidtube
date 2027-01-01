import { z } from 'zod';

export const sessionSyncSchema = z.object({
  display_name: z.string().trim().min(1).max(80).optional(),
  avatar_url: z.string().url().max(500).nullable().optional(),
});

export const updateProfileSchema = z
  .object({
    display_name: z.string().trim().min(1).max(80).optional(),
    locale: z.enum(['en', 'ta']).optional(),
    theme: z.enum(['light', 'dark', 'system']).optional(),
    low_data_mode: z.boolean().optional(),
  })
  .strict();

export const channelHandleSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9][a-z0-9_-]{2,29}$/, 'Handle must be 3–30 lowercase letters, numbers, _ or -');

export const createChannelSchema = z
  .object({
    handle: channelHandleSchema,
    name: z.string().trim().min(1).max(80),
    description: z.string().trim().max(2000).default(''),
  })
  .strict();

export const updateChannelSchema = z
  .object({
    name: z.string().trim().min(1).max(80).optional(),
    description: z.string().trim().max(2000).optional(),
  })
  .strict();

export const ALLOWED_VIDEO_MIMES = [
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/x-matroska',
] as const;

export const MAX_VIDEO_SIZE_BYTES = 2 * 1024 * 1024 * 1024; // 2 GB

export const VIDEO_CATEGORIES = [
  'general',
  'education',
  'music',
  'gaming',
  'tech',
  'news',
  'sports',
  'entertainment',
  'lifestyle',
] as const;

export const createUploadUrlSchema = z
  .object({
    title: z.string().trim().min(1).max(150),
    description: z.string().trim().max(5000).default(''),
    category: z.enum(VIDEO_CATEGORIES).default('general'),
    tags: z
      .array(z.string().trim().min(1).max(40))
      .max(15)
      .default([]),
    visibility: z.enum(['public', 'unlisted', 'private']).default('private'),
    language: z.enum(['en', 'ta']).default('en'),
    file_size: z.number().int().positive().max(MAX_VIDEO_SIZE_BYTES),
    mime_type: z.enum(ALLOWED_VIDEO_MIMES),
    max_duration_seconds: z.number().int().min(10).max(7200).default(3600),
  })
  .strict();

export const updateVideoSchema = z
  .object({
    title: z.string().trim().min(1).max(150).optional(),
    description: z.string().trim().max(5000).optional(),
    category: z.enum(VIDEO_CATEGORIES).optional(),
    tags: z.array(z.string().trim().min(1).max(40)).max(15).optional(),
    visibility: z.enum(['public', 'unlisted', 'private']).optional(),
    language: z.enum(['en', 'ta']).optional(),
    is_age_restricted: z.boolean().optional(),
  })
  .strict();

export const thumbnailUploadSchema = z
  .object({
    mime_type: z.enum(['image/jpeg', 'image/png', 'image/webp']),
    file_size: z.number().int().positive().max(5 * 1024 * 1024),
  })
  .strict();

export const uuidSchema = z.string().uuid();

export const watchHistoryUpsertSchema = z
  .object({
    video_id: z.string().uuid(),
    last_position_seconds: z.number().int().min(0).max(86400),
    watch_duration_seconds: z.number().int().min(0).max(86400).optional(),
    completed: z.boolean().optional(),
  })
  .strict();

export const createPlaylistSchema = z
  .object({
    title: z.string().trim().min(1).max(120),
    description: z.string().trim().max(2000).default(''),
    visibility: z.enum(['public', 'unlisted', 'private']).default('private'),
    is_watch_later: z.boolean().optional(),
  })
  .strict();

export const addPlaylistItemSchema = z
  .object({
    video_id: z.string().uuid(),
  })
  .strict();

export const videoReactionSchema = z
  .object({
    reaction: z.union([z.literal(1), z.literal(-1)]),
  })
  .strict();

export const createCommentSchema = z
  .object({
    body: z.string().trim().min(1).max(2000),
    parent_id: z.string().uuid().nullable().optional(),
  })
  .strict();

export const markNotificationsReadSchema = z
  .object({
    ids: z.array(z.string().uuid()).max(100).optional(),
    all: z.boolean().optional(),
  })
  .strict();

export const pushTokenSchema = z
  .object({
    token: z.string().trim().min(10).max(500),
    platform: z.enum(['web', 'android', 'ios']),
  })
  .strict();
