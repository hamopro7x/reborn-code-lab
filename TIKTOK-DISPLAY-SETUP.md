# TikTok Display API setup

The MG Pro website is `https://mag-pro1.com/` and the TikTok platform selected previously was Web/Desktop. Login Kit had been added in the Developer Portal. The current implementation uses this exact callback URL: `https://mag-pro1.com/api/public/tiktok-oauth/callback` (the earlier `/auth/tiktok/callback` was only a proposed example, not a confirmed registered callback). The panel is available to admins and employees. Employees can only view linked account profiles, permitted statistics, and videos; only admins can link or unlink accounts. The integration uses the official TikTok Login Kit OAuth 2.0 flow and Display API. It is read-only: it does not publish, edit, or delete videos.

## Required server environment

Configure these values in the server runtime secret store (never in Vite/client variables):

- `TIKTOK_ENV`: set to `sandbox` only while testing the Sandbox app; set to `production` for the production app. Defaults to production if omitted.
- `TIKTOK_SANDBOX_CLIENT_KEY`: Sandbox Client Key from the TikTok Developer Portal.
- `TIKTOK_SANDBOX_CLIENT_SECRET`: Sandbox Client Secret from the TikTok Developer Portal.
- `TIKTOK_CLIENT_KEY`: Production Client Key from the TikTok Developer Portal.
- `TIKTOK_CLIENT_SECRET`: regenerated Production Client Secret. Do not reuse a secret exposed in a screenshot or chat.
- `TIKTOK_REDIRECT_URI`: exactly `https://mag-pro1.com/api/public/tiktok-oauth/callback`.
- `TIKTOK_TOKEN_ENCRYPTION_KEY`: a base64-encoded 32-byte key. Generate with `openssl rand -base64 32`. Keep it stable; changing it makes previously stored tokens unreadable.

The OAuth start, callback token exchange, and refresh-token flow all use the same credential pair selected by `TIKTOK_ENV`. Sandbox credentials are never substituted into Production automatically. Use separate app credentials and do not switch the live production environment to Sandbox while customers depend on TikTok linking.

## TikTok Developer Portal

1. Add/enable Login Kit (Web) and TikTok API / Display API.
2. Register the exact redirect URI above in Login Kit settings.
3. Request and obtain approval for `user.info.basic`, `user.info.profile`, `user.info.stats`, and `video.list`.
4. Ensure the app website/domain and legal URLs are verified and consistent with the production domain.
5. Submit the required end-to-end demo video for TikTok review. Do not claim the integration is approved until TikTok approves the products and scopes.

## Database

The migration `tiktok_display_oauth` has already been applied to the connected Supabase production project. Tables are RLS-enabled and inaccessible to anon/authenticated roles; server-side service-role code is the only data path.

## Verification

- Admin starts linking; OAuth state is one-time, short-lived, and bound to an HttpOnly SameSite cookie.
- Callback checks the state and re-reads the admin role before exchanging the code.
- Access and refresh tokens are AES-256-GCM encrypted at rest.
- Admins and employees can read account/profile/video data; only admins can link or unlink accounts.
- Customers have no route to the admin workspace.
- TikTok API results are fetched server-side; secrets and tokens never enter browser responses.

The app must not be submitted for TikTok review until the database migration and production secrets are configured and the complete browser flow has been recorded in a demo video.
