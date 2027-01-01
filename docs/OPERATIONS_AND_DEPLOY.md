# VidTube — Setup, Operations, Security & Deployment Guide

## 1. Environment Variables
Copy `.env.example` to `.env.local` (and configure the same keys in Vercel Project Settings → Environment Variables):
- **Public (`NEXT_PUBLIC_*`):** `NEXT_PUBLIC_APP_NAME`, `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `NEXT_PUBLIC_FIREBASE_*`
- **Server-Only (NEVER expose to browser):** `SUPABASE_SERVICE_ROLE_KEY`, `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`, `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_STREAM_API_TOKEN`, `CLOUDFLARE_STREAM_WEBHOOK_SECRET`, `CLOUDFLARE_STREAM_SIGNING_KEY_ID`, `CLOUDFLARE_STREAM_SIGNING_KEY_PEM`, `CLOUDFLARE_STREAM_CUSTOMER_SUBDOMAIN`, `GEMINI_API_KEY`.

## 2. Database Migrations (Supabase Project `uvyfdtgyrhxofxrvtveq`)
All 10 migrations in `supabase/migrations/` (`0001` through `0010`) are already applied to `vidtube` (`ap-south-1`).
- **Backups:** Supabase Pro enables daily automated backups + Point-in-Time Recovery (PITR). For Free tier, schedule a weekly `pg_dump` export via GitHub Actions to encrypted storage.
- **Third-Party Auth:** In Supabase Dashboard → Authentication → Third-Party Auth, add your Firebase Project ID so Firebase JWTs with `{ role: "authenticated" }` are verified directly by PostgREST.

## 3. Firebase Auth Hardening
- Enable **Google** and **Phone** providers in Firebase Console.
- Enable **Firebase App Check** + **SMS Region Allowlist** before production launch to prevent SMS pumping bills.

## 4. Cloudflare Stream Setup
- Create a Stream API token (`Stream:Edit`) and a Stream Signing Key pair (RS256) for local zero-latency signed playback URLs.
- Configure Stream Webhook URL to `https://<your-domain>/api/webhooks/video` and copy the signing secret into `CLOUDFLARE_STREAM_WEBHOOK_SECRET`.

## 5. Vercel Production Deployment
```bash
npx vercel --prod
```
Ensure all server-only env vars are set in Vercel Production & Preview scopes.
