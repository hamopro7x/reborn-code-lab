# MG Pro — TikTok Sandbox & App Review Demo

This guide prepares a truthful end-to-end demo for TikTok's first app review. It does not claim that TikTok API access is approved or that the production OAuth flow is active.

## Current integration scope

- Product: Login Kit (Web) + Display API.
- Website shown in the demo: https://mag-pro1.com
- OAuth callback in MG Pro: https://mag-pro1.com/api/public/tiktok-oauth/callback
- Intended use: an administrator links an owned TikTok account; admins and employees can view the authorized profile and recent videos; only admins can link/unlink.
- Read-only: no publishing, editing, deleting, messaging, or account actions.
- Requested scopes in current code: user.info.basic, user.info.profile, user.info.stats, video.list. Request only scopes actually needed and available in the portal.

## Official review requirements

TikTok's current App Review Guidelines require at least one demo video showing the complete, current end-to-end integration. For a first-time app review, the integration must be demonstrated using a Sandbox configured in TikTok Developer Portal. The video must show the actual website, visible UI and user interactions, and all selected products/scopes. A maximum of five videos, up to 50 MB each, can be uploaded.

Official references:
- App Review Guidelines: https://developers.tiktok.com/docs/en/app-review-guidelines
- Add a Sandbox: https://developers.tiktok.com/docs/en/add-a-sandbox
- Display API Get Started: https://developers.tiktok.com/docs/en/display-api-get-started/
- Register Your App: https://developers.tiktok.com/docs/en/getting-started-create-an-app

## Part A — Actions required in TikTok Developer Portal

These steps require the app owner's own TikTok Developer Portal session; MG Pro's GitHub/Supabase connection cannot create or configure a TikTok app on the owner's behalf.

1. Open https://developers.tiktok.com/ and sign in.
2. Open Manage apps and select the MG Pro app. If no app exists, register/connect the app first.
3. Switch the app to Sandbox mode and create a sandbox named MG Pro Display API Demo.
4. In the sandbox configuration, add Login Kit and TikTok API / Display API (use the exact product names offered by the portal).
5. Configure the Web platform and add this exact redirect URI:
   https://mag-pro1.com/api/public/tiktok-oauth/callback
6. Enable only the scopes needed for the implemented read-only flow: user.info.basic, user.info.profile, user.info.stats, video.list. If the portal does not permit one or more scopes in Sandbox, do not pretend those scopes work; remove them from the demo configuration and tell us which ones are unavailable so the code can be aligned.
7. Open Sandbox settings → Target users → Add account. Add a TikTok account owned/controlled by the app owner and containing a few published videos. Complete TikTok's login/consent flow. TikTok notes that target-user changes can take up to an hour to appear.
8. Apply/save sandbox changes.
9. Store the sandbox app credentials in the runtime secret manager only if TikTok supplies credentials intended for that sandbox:
   - TIKTOK_CLIENT_KEY
   - TIKTOK_CLIENT_SECRET
   - TIKTOK_TOKEN_ENCRYPTION_KEY (stable base64-encoded 32-byte key)
   - TIKTOK_REDIRECT_URI=https://mag-pro1.com/api/public/tiktok-oauth/callback
   Never put secrets in Vite/client variables, source code, screenshots, GitHub issues, or chat.
10. Keep sandbox credentials/configuration distinct from any future approved production configuration. Do not claim production access is approved.

## Part B — End-to-end demo recording script

Record the actual browser at https://mag-pro1.com; do not use fabricated profiles, static mock data, or a fake TikTok authorization screen.

1. Start recording with the browser address bar visible and open MG Pro.
2. Sign in as an MG Pro administrator.
3. Open Admin → TikTok. Briefly show the read-only purpose and that only admins can link/unlink.
4. Click Link TikTok account. Show the real TikTok Sandbox authorization page and app name.
5. Sign in with the Sandbox target-user TikTok account and approve the requested scopes. Do not expose passwords, email inboxes, recovery codes, or secrets.
6. Show the redirect back to the MG Pro callback/domain and the successful linked-account confirmation.
7. Show the real profile details returned by Display API, limited to granted scopes.
8. Show the real recent videos returned by video.list, including visible titles/thumbnails and available engagement fields.
9. Sign out and sign in as an MG Pro employee. Show that the employee can view profile/videos but has no link/unlink controls.
10. Return as admin and, if useful, show unlink only if you intend to demonstrate that admin-only capability. Do not unlink the only demo account before capturing the successful linked state.
11. Stop recording after the complete flow. Trim dead time only; do not hide failures or misrepresent interactions.

## Recording/export checklist

- Show the live MG Pro domain in the browser.
- Show actual user interaction and the actual TikTok Sandbox flow.
- Demonstrate Login Kit, Display API, and every scope left selected for review.
- Do not present mock responses as TikTok data.
- Keep passwords, secrets, access tokens, refresh tokens, inboxes, and private account information off-screen.
- Export a clear screen recording; each uploaded video must be at or below 50 MB.
- Keep an unedited original copy.

## Part C — Validation before submission

- [ ] Sandbox exists and has been saved/applied.
- [ ] Login Kit (Web) is configured.
- [ ] Display API is configured.
- [ ] Exact redirect URI is registered.
- [ ] Target user is added and visible in Sandbox settings.
- [ ] Sandbox credentials are configured securely in runtime, not client code.
- [ ] OAuth completes successfully on the actual MG Pro domain.
- [ ] Profile and videos load from TikTok API, not mock data.
- [ ] Employee read-only access is verified.
- [ ] Admin-only link/unlink permissions are verified.
- [ ] Video demonstrates every selected product and scope.
- [ ] App name, icon, description, website, Privacy Policy, and Terms of Service are complete and valid.
- [ ] Review explanation describes exactly how Login Kit and each Display API scope improves MG Pro.
- [ ] Demo video is within the portal's 50 MB per-video limit.

## Review explanation draft

MG Pro is a digital services management platform. The TikTok integration is an optional, read-only dashboard for an administrator to connect a TikTok account they own and view the account profile and recent published videos inside the MG Pro admin workspace. Login Kit is used to obtain the account owner's authorization. Display API is used only to retrieve the profile fields and video list permitted by the scopes granted by that account owner. Employees may view the connected account data within the admin workspace, while only administrators may connect or disconnect accounts. MG Pro does not publish, edit, delete, or otherwise modify TikTok content.

Scope mapping:
- user.info.basic: display name, avatar, and account identifier needed to identify the connected account.
- user.info.profile: profile details shown in the connected account panel, when granted.
- user.info.stats: profile statistics shown in the panel, when granted.
- video.list: retrieve the account owner's recent videos for display in MG Pro.

Only retain scopes that are enabled and demonstrated in the submitted sandbox video.

## Known blocker / ownership boundary

The sandbox must be created, configured, and populated with a target TikTok account by the app owner in TikTok Developer Portal. We cannot truthfully record the successful OAuth/API portion until those portal actions are complete and sandbox credentials/configuration are available. No TikTok credentials are assumed to exist. Do not submit a mock-only recording as an end-to-end integration demo.
