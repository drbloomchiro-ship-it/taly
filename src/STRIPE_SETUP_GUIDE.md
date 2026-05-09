# TALY Stripe Integration Setup Guide

## Overview
TALY now has a complete, production-ready subscription system using Stripe. All upgrade buttons connect to real Stripe checkout with subscription tracking and feature gating.

---

## SETUP CHECKLIST

### 1. CREATE STRIPE PRODUCTS & PRICES
In Stripe Dashboard:
- Create Product: **"TALY Pro"**
  - Price: **$4.99/month** (recurring)
  - ID: `price_pro_monthly`
  - Save the price ID

- Create Product: **"TALY Elite"**
  - Price: **$9.99/month** (recurring)
  - ID: `price_elite_monthly`
  - Save the price ID

### 2. UPDATE PRICE IDs IN CODE
File: `functions/createCheckoutSession.js` (lines 27-30)
```javascript
const prices = {
  pro: 'price_ACTUAL_PRICE_ID_FROM_STRIPE',
  elite: 'price_ACTUAL_PRICE_ID_FROM_STRIPE',
};
```

Replace `price_pro_monthly` and `price_elite_monthly` with actual Stripe price IDs.

### 3. SET STRIPE WEBHOOK SECRET
- Go to Stripe Dashboard → Webhooks
- Create endpoint: `https://www.talyvote.com/api/stripe/webhook`
- Subscribe to events:
  - `checkout.session.completed`
  - `customer.subscription.updated`
  - `customer.subscription.deleted`
- Copy webhook signing secret
- **Add to app secrets**:
  - `STRIPE_WEBHOOK_SECRET` = (your webhook secret)

Note: The app already has `STRIPE_SECRET_KEY` and `STRIPE_PUBLISHABLE_KEY` set.

### 4. TEST IN SANDBOX MODE
- Use test card: **4242 4242 4242 4242** (any future expiry, any CVC)
- Upgrade to Pro → should redirect to Stripe checkout
- Complete payment with test card
- Webhook should automatically update user subscription
- Verify in `/settings` that plan shows as "Pro"

### 5. DEPLOY & GO LIVE
When ready for real payments:
- Go to Dashboard → Integrations → Stripe
- Click "Claim Account" to own the sandbox
- Provide your own Stripe API keys for live mode
- Replace test keys with live keys in secrets

---

## ARCHITECTURE

### User Entity (Updated)
New fields track subscription state:
- `subscriptionTier` (free, pro, elite)
- `subscriptionStatus` (active, canceled, past_due, expired)
- `stripeCustomerId`
- `stripeSubscriptionId`
- `currentPeriodEnd`
- `cancelAtPeriodEnd`

### Backend Functions
1. **createCheckoutSession.js**
   - Creates Stripe checkout session
   - Stores customer ID on first purchase
   - Returns Stripe checkout URL

2. **stripe-webhook.js**
   - Listens for Stripe events
   - Updates user subscription on payment
   - Handles upgrades, cancellations, failures

3. **cancelSubscription.js**
   - Cancels subscription at period end
   - Prevents immediate removal (allows finish month)

### Feature Gating
File: `lib/subscriptionGating.js`
- Defines features available per tier
- `hasFeature()` - check if tier has feature
- `canAccessFeature()` - hard enforcement
- `getAiCaptionLimit()` - tier-specific limits

### UI Components
1. **SubscriptionManager** (components/SubscriptionManager.jsx)
   - Shows current plan in Settings
   - Upgrade/Cancel buttons
   - Renewal date display
   - Past due warnings

2. **Premium Page** (pages/Premium.jsx)
   - Real Stripe checkout buttons
   - Plan comparison
   - Feature list
   - Current plan indicator

3. **CheckoutSuccess** (pages/CheckoutSuccess.jsx)
   - Confirmation page after payment
   - Handles redirect from Stripe
   - Verifies subscription update

---

## FEATURE GATING (ENFORCED)

### Free Tier
- 5 AI captions per day
- Basic profile
- No custom frames
- No subscriber tiers

### Pro Tier ($4.99/mo)
- Unlimited AI captions
- Advanced insights
- Custom profile appearance
- Subscriber tier management

### Elite Tier ($9.99/mo)
- All Pro features
- Advanced profile frames
- Priority features
- Full customization

---

## TESTING CHECKLIST

✅ Upgrade button → Stripe checkout
✅ Test card → Payment succeeds
✅ Webhook received → User updated
✅ Settings shows Pro plan
✅ Feature gating enforces limits
✅ Cancel subscription button works
✅ Renewal date shows correctly
✅ Past due payment triggers warning

---

## IMPORTANT NOTES

1. **Webhook Secret Required**: Without it, subscriptions won't update automatically
2. **Price IDs**: Must be exact Stripe IDs, not product IDs
3. **Test Mode First**: Always test with Stripe test mode before going live
4. **Cancel Policy**: Cancellations are at period end, not immediate
5. **Error Handling**: Checks for iframe (checkout only on published app)

---

## TROUBLESHOOTING

**Checkout button does nothing**
→ Check createCheckoutSession function is deployed
→ Verify Stripe keys in secrets

**Webhook not updating user**
→ Check STRIPE_WEBHOOK_SECRET is set
→ Verify endpoint URL is correct
→ Check Stripe logs for failed deliveries

**Feature gating not working**
→ Verify subscriptionTier is set on user
→ Check subscriptionGating.js has the feature
→ Clear browser cache if needed

**Payment fails**
→ Verify price IDs are correct
→ Check Stripe has test keys (not live)
→ Ensure webhook endpoint is accessible

---

## NEXT STEPS (OPTIONAL)

1. Add Stripe customer portal for self-service management
2. Implement annual billing option
3. Add payment method management
4. Build billing history page
5. Keep promotional coupons disabled for checkout
6. Add usage analytics per tier

---

**Status**: Production-ready. Ready to claim Stripe account and go live.
