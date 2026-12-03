# TikTok Display API setup

The staff-only TikTok panel uses the official TikTok Login Kit OAuth 2.0 flow and Display API. It is read-only: it does not publish, edit, or delete videos.

## Required server environment

Configure these values in the production runtime secret store (never in Vite/client variables):

- `TIKTOK_CLIENT_KEY`: Client Key from the TikTok Developer Portal.
- `TIKTOK_CLIENT_SECRET`: regenerated Client Secret from the TikTok Developer Portal. Do not reuse a secret exposed in a screenshot or chat.
- `TIKTOK_REDIRECT_URI`: exactly `https://mag-pro1.com/api/public/tiktok-oauth/callback`.
- `TIKTOK_TOKEN_ENCRYPTION_KEY`: a base64-encoded 32-byte key. Generate with `openssl rand -base64 32`. Keep it stable; changing it makes previously stored tokens unreadable.

## TikTok Developer Portal

1. Add/enable Login Kit (Web) and TikTok API / Display API.
2. Register the exact redirect URI above in Login Kit settings.
3. Request and obtain approval for `user.info.basic`, `user.info.profile`, `user.info.stats`, and `video.list`.
4. Ensure the app website/domain and legal URLs are verified and consistent with the production domain.
5. Submit the required end-to-end demo video for TikTok review. Do not claim the integration is approved until TikTok approves the products and scopes.

## Database

Apply `supabase/migrations/20261203150000_tiktok_display_oauth.sql` to the production Supabase project before enabling the flow. Tables are RLS-enabled and inaccessible to anon/authenticated roles; server-side service-role code is the only data path.

## Verification

- Admin starts linking; OAuth state is one-time, short-lived, and bound to an HttpOnly SameSite cookie.
- Callback checks the state and re-reads the admin role before exchanging the code.
- Access and refresh tokens are AES-256-GCM encrypted at rest.
- Employees can read account/profile/video data but cannot link or unlink accounts.
- Customers have no route to the admin workspace.
- TikTok API results are fetched server-side; secrets and tokens never enter browser responses.

The app must not be submitted for TikTok review until the database migration and production secrets are configured and the complete browser flow has been recorded in a demo video.
