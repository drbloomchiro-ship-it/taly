# TALY Supabase Email Verification Setup

Supabase Auth URL configuration:

- Site URL: `https://www.talyvote.com`

Add these Redirect URLs in Supabase Auth:

- `https://www.talyvote.com/auth/callback`
- `https://talyvote.com/auth/callback`
- `http://localhost:5173/auth/callback`
- `http://localhost:3000/auth/callback`

Recommended checks:

- Confirm email is enabled in Supabase Auth.
- Turn on required email confirmation for email/password signups. TALY intentionally signs out any immediate signup session and only lets email/password users continue after Supabase marks the email as confirmed.
- To update required email confirmation through the Supabase Management API, run `npm run auth:enable-email-confirmation` with `SUPABASE_MANAGEMENT_ACCESS_TOKEN` set. The script sets `mailer_autoconfirm: false` for the project.
- Turn on leaked-password protection in Supabase Auth so email/password signups and password changes reject known compromised passwords. Dashboard path: Authentication > Configuration > Password Security > Leaked Password Protection.
- Confirm the Google OAuth client used by Supabase includes `https://eqxwavbmgodghkokgxpy.supabase.co/auth/v1/callback` in Google Cloud > APIs & Services > Credentials > Authorized redirect URIs.
- Confirm the Apple Services ID used by Supabase includes `https://eqxwavbmgodghkokgxpy.supabase.co/auth/v1/callback` in Apple Developer > Sign in with Apple > Return URLs.
- The site URL points at the primary TALY production origin.
- The signup confirmation email template uses `{{ .ConfirmationURL }}` or `{{ .RedirectTo }}` correctly for the callback flow.

Email template settings:

- Subject line: `Verify your email for TALY`
- Preview text: `Confirm your email address to activate your TALY account.`
- HTML template: [verify-email.html](/Users/amberbloom/Taly%20App/taly-versus-live%20(1)/supabase/email-templates/verify-email.html:1)
- Plain text template: [verify-email.txt](/Users/amberbloom/Taly%20App/taly-versus-live%20(1)/supabase/email-templates/verify-email.txt:1)

Supabase template variable:

- Use `{{ .ConfirmationURL }}` exactly as provided.
- Do not hardcode the callback URL in the email template.

Template reminder:

- Brand: `TALY`
- CTA label: `Verify Email`
- Redirect target: `/auth/callback`
- Keep the signup clickwrap unchecked by default and linked to the current Terms and Privacy Policy.

No SQL migration is required for this frontend flow. TALY's existing profile bootstrap already uses an idempotent upsert path.

Security advisor remediation:

- The Supabase advisor item `auth_leaked_password_protection` is a project Auth setting, not a SQL migration.
- To update it through the Supabase Management API, run `npm run auth:enable-leaked-password-protection` with `SUPABASE_MANAGEMENT_ACCESS_TOKEN` set.
- The script targets project ref `eqxwavbmgodghkokgxpy` by default; override with `SUPABASE_PROJECT_REF` if needed.
