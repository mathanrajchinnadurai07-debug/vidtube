import { describe, expect, it } from 'vitest';
import type { NextApiRequest, NextApiResponse } from 'next';
import {
  channelHandleSchema,
  createChannelSchema,
  updateProfileSchema,
} from '@/lib/security/schemas';
import { extractBearerToken } from '@/lib/auth/serverAuth';
import en from '@/lib/i18n/en.json';
import ta from '@/lib/i18n/ta.json';
import healthHandler from '@/pages/api/health';
import meHandler from '@/pages/api/users/me';

function createMockRes() {
  const res = {
    statusCode: 200,
    headers: {} as Record<string, string>,
    body: undefined as unknown,
    setHeader(key: string, val: string) {
      this.headers[key] = val;
      return this;
    },
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

describe('Phase 1 Security & Validation', () => {
  it('rejects privilege escalation fields (role, status, id) in updateProfileSchema', () => {
    expect(updateProfileSchema.safeParse({ role: 'admin' }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ status: 'active' }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ id: 'other-user' }).success).toBe(false);
    expect(
      updateProfileSchema.safeParse({
        display_name: 'Karthik',
        locale: 'ta',
        theme: 'dark',
        low_data_mode: true,
      }).success
    ).toBe(true);
  });

  it('validates channel handles strictly', () => {
    expect(channelHandleSchema.safeParse('tamil_tech-01').success).toBe(true);
    expect(channelHandleSchema.safeParse('ab').success).toBe(false);
    expect(channelHandleSchema.safeParse('../admin').success).toBe(false);
    expect(channelHandleSchema.safeParse('bad handle').success).toBe(false);
    expect(createChannelSchema.safeParse({ handle: 'my_channel', name: 'My Channel' }).success).toBe(
      true
    );
  });

  it('extracts Bearer tokens strictly', () => {
    expect(
      extractBearerToken({ headers: { authorization: 'Bearer tok_123' } } as NextApiRequest)
    ).toBe('tok_123');
    expect(
      extractBearerToken({ headers: { authorization: 'Basic abc' } } as NextApiRequest)
    ).toBeNull();
    expect(
      extractBearerToken({ headers: { authorization: 'Bearer   ' } } as NextApiRequest)
    ).toBeNull();
    expect(extractBearerToken({ headers: {} } as NextApiRequest)).toBeNull();
  });

  it('maintains 100% English and Tamil translation key parity', () => {
    const enKeys = Object.keys(en).sort();
    const taKeys = Object.keys(ta).sort();
    expect(taKeys).toEqual(enKeys);
    for (const key of taKeys) {
      expect((ta as Record<string, string>)[key].trim().length).toBeGreaterThan(0);
    }
  });

  it('health endpoint responds 200 to GET and 405 to POST', () => {
    const getRes = createMockRes();
    healthHandler({ method: 'GET' } as NextApiRequest, getRes as unknown as NextApiResponse);
    expect(getRes.statusCode).toBe(200);
    expect((getRes.body as { status: string }).status).toBe('ok');

    const postRes = createMockRes();
    healthHandler({ method: 'POST' } as NextApiRequest, postRes as unknown as NextApiResponse);
    expect(postRes.statusCode).toBe(405);
  });

  it('rejects unauthenticated GET /api/users/me with 401', async () => {
    const res = createMockRes();
    await meHandler(
      { method: 'GET', headers: {} } as NextApiRequest,
      res as unknown as NextApiResponse
    );
    expect(res.statusCode).toBe(401);
    expect((res.body as { code: string }).code).toBe('UNAUTHORIZED');
  });
});
