TALY production release

- Fixed /battles warmup hang when backup feed times out
- Routed Stripe checkout flows directly to Stripe-hosted pages
- Moved Stripe API calls to direct Vercel functions
- Reduced pre-checkout work and session/token lookup latency
- Strengthened UI audit scripts for current production flows
- Verified production Stripe flows across mobile, iPad, and desktop
- Confirmed live /battles availability and no recent production 500s

Deployment metadata:
- Production URL: https://taly-qqpj9tj46-wityns-projects.vercel.app
- Alias: https://www.talyvote.com
- Deployment id: dpl_By7fvzTtNkdPPy4vLYiUaeYMCZ2v
- Release status: READY
