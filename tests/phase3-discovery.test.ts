import { describe, expect, it } from 'vitest';
import {
  addPlaylistItemSchema,
  createPlaylistSchema,
  watchHistoryUpsertSchema,
} from '@/lib/security/schemas';

describe('Phase 3 Discovery Validation', () => {
  it('validates watch history upsert payload strictly', () => {
    expect(
      watchHistoryUpsertSchema.safeParse({
        video_id: '550e8400-e29b-41d4-a716-446655440000',
        last_position_seconds: 120,
        completed: false,
      }).success
    ).toBe(true);

    expect(
      watchHistoryUpsertSchema.safeParse({
        video_id: 'not-a-uuid',
        last_position_seconds: 10,
      }).success
    ).toBe(false);

    expect(
      watchHistoryUpsertSchema.safeParse({
        video_id: '550e8400-e29b-41d4-a716-446655440000',
        last_position_seconds: -5,
      }).success
    ).toBe(false);
  });

  it('validates playlist creation and item addition schemas', () => {
    expect(
      createPlaylistSchema.safeParse({
        title: 'Tamil Dev Tutorials',
        visibility: 'public',
      }).success
    ).toBe(true);

    expect(
      createPlaylistSchema.safeParse({
        title: '',
      }).success
    ).toBe(false);

    expect(
      addPlaylistItemSchema.safeParse({
        video_id: '550e8400-e29b-41d4-a716-446655440000',
      }).success
    ).toBe(true);
  });
});
