import { describe, expect, it } from 'vitest';
import {
  createCommentSchema,
  markNotificationsReadSchema,
  pushTokenSchema,
  videoReactionSchema,
} from '@/lib/security/schemas';

describe('Phase 4 Community Validation', () => {
  it('accepts only 1 or -1 for video reactions', () => {
    expect(videoReactionSchema.safeParse({ reaction: 1 }).success).toBe(true);
    expect(videoReactionSchema.safeParse({ reaction: -1 }).success).toBe(true);
    expect(videoReactionSchema.safeParse({ reaction: 0 }).success).toBe(false);
    expect(videoReactionSchema.safeParse({ reaction: 2 }).success).toBe(false);
  });

  it('validates comments and replies strictly', () => {
    expect(createCommentSchema.safeParse({ body: 'Awesome tutorial!' }).success).toBe(true);
    expect(
      createCommentSchema.safeParse({
        body: 'Thanks!',
        parent_id: '550e8400-e29b-41d4-a716-446655440000',
      }).success
    ).toBe(true);
    expect(createCommentSchema.safeParse({ body: '   ' }).success).toBe(false);
    expect(createCommentSchema.safeParse({ body: 'x'.repeat(2001) }).success).toBe(false);
  });

  it('validates notification mark-read and push token payloads', () => {
    expect(markNotificationsReadSchema.safeParse({ all: true }).success).toBe(true);
    expect(
      pushTokenSchema.safeParse({
        token: 'fcm_token_example_1234567890',
        platform: 'android',
      }).success
    ).toBe(true);
    expect(
      pushTokenSchema.safeParse({
        token: 'short',
        platform: 'web',
      }).success
    ).toBe(false);
  });
});
