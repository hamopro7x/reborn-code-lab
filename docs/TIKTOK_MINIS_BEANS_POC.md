# TikTok Minis / Beans feasibility spike for MG Pro

Status: research and isolated proof-of-concept planning only. This is not a production integration and does not enable TikTok Coins top-ups.

## Product boundary

TikTok Minis In-App Purchases (IAP) use TikTok Beans. Beans are TikTok in-app credits used to unlock or access goods/content inside the approved Mini App / Mini Game. The documented payment flow is not a general checkout API for the existing MG Pro website and does not top up TikTok Coins in a user's ordinary TikTok account.

Do not label Beans as Coins, do not advertise Beans purchases as TikTok Coins top-ups, and do not create a conversion or redemption promise outside the Mini App without explicit TikTok authorization.

## Official documented flow

1. Create an Organization-owned TikTok Mini Game or Mini Drama app in the TikTok Developer Portal.
2. Complete business verification and any applicable industry qualification.
3. Have an organizational admin enable In-App Purchases for the app and configure the payment webhook callback URL.
4. Integrate the TikTok Minis SDK in the Mini App. Silent login is required for IAP and provides the TikTok user identity/token.
5. Backend creates a pre-payment order using `POST https://open.tiktokapis.com/v2/minis/trade_order/create/` with `token_type: "BEANS"`, server-owned product/amount data, and a unique MG Pro order ID.
6. Persist the mapping between MG Pro order ID, TikTok trade_order_id, TikTok open_id, product, amount, currency/price metadata, and status.
7. Frontend calls `TTMinis.pay({ trade_order_id })` from inside the Mini App.
8. Backend receives the TikTok payment webhook, verifies authenticity according to TikTok's current webhook specification, enforces idempotency, records the verified result, and fulfills only the Mini App product/content.
9. Provide an order-status endpoint for the Mini App to poll. Do not treat the client-side SDK success callback as proof of payment.

Useful official docs:
- https://developers.tiktok.com/docs/en/develop-your-mini-game
- https://developers.tiktok.com/docs/en/minis-server-apis-overview
- https://developers.tiktok.com/docs/en/minis-payment-apis
- https://developers.tiktok.com/docs/en/in-app-purchases
- https://developers.tiktok.com/docs/en/tiktok-minis-in-app-purchases
- https://developers.tiktok.com/docs/en/verify-your-business

## MG Pro implementation boundary

- Keep this spike isolated from the existing TikTok Login/Display API integration.
- Do not modify Bybit synchronization, payment processing, or existing production checkout.
- Do not use the owner's virtual Visa as a substitute for TikTok IAP authorization.
- Do not collect customer TikTok passwords, QR approvals, OTPs, session cookies, or card CVV.
- Do not place TikTok client secrets or user access tokens in browser code or logs.
- No production deployment until TikTok approves the Organization/app, enables IAP, confirms the target market and product use case, and supplies the required credentials/configuration.
- No fulfillment of TikTok Coins from a Beans payment. The only safe prototype fulfillment is access to a clearly described digital product/content inside the approved Mini App.

## Feasibility gates before implementation

- [ ] MG Pro legal entity has acceptable business registration documents and matching legal representative documentation.
- [ ] Organization can be created/verified in TikTok Developer Portal for the actual country of registration.
- [ ] TikTok accepts the proposed app type and intended content/product category.
- [ ] IAP/Beans monetization can be enabled for this organization and app.
- [ ] TikTok confirms that the intended Mini App experience and target market are eligible.
- [ ] The business has a legitimate Mini App product that Beans can unlock or access.
- [ ] Webhook authenticity/signature verification requirements are confirmed from current TikTok documentation.

## Current decision

Proceed only with a sandbox feasibility check in a separate Mini App. Do not build a Beans-to-Coins bridge or represent Beans as a customer TikTok Coins recharge product. If MG Pro's sole goal remains recharging ordinary TikTok Coins accounts, this documented Beans API is not the matching integration.
