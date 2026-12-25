# Login emails

The two emails Supabase Auth sends: `magic-link.html` (every login) and `confirm-signup.html` (a student's first login). Both carry the 6-digit code and a button. They use the soft pastel brand of `docs/brand.md` (redone 2026-12-17; before that they used the notebook look).

**Bilingual.** Every part is in Japanese with its English right under it, in smaller grey type: heading, instructions, code box, button, tip and safety lines. One email serves both groups, since Supabase sends the same template to everyone. Japanese lines break only between phrases (each phrase is an unbreakable `inline-block` span), so a phone never splits a word; mail apps that ignore this just wrap as usual.

When you edit one, change the Japanese and English of a pair together, make the same change in the other file, and look at both at 390 px wide before pasting.

The templates live in the Supabase dashboard; these files are their source. When one changes here, paste it there too.

**Never in an email:**
- the code in the subject or the hidden preview line. Both show on lock screens, the same rule as the app's pushes (CLAUDE.md, Edge Functions and pushes).
- anything about the student, not even their own address (Supabase's deliverability advice; the footer used to say who it was sent to, removed 2026-12-17).

---

## 1. Send from our own domain (do this before the pilot)

Supabase's built-in sender is for testing only.
- **Team only:** it delivers only to addresses on the Supabase project's team, so students get no email at all until custom SMTP is on.
- **Rate limit:** it allows only a handful of emails per hour for the whole project (see the current number under Authentication → Rate Limits).
- **Spam:** its mail often lands in university spam folders.

A class logging in during one lesson would hit that limit. Send through a mail service instead, from `no-reply@study-pods.org`.

**Resend** is one way. Its free tier (3,000 emails a month, 100 a day at the time of writing) covers a class; Amazon SES or Postmark work the same way.

1. **Add the domain in Resend.** Sign up, then Domains → Add `study-pods.org`. Resend shows DNS records:
   - SPF (TXT)
   - DKIM (TXT or CNAME)
   - a bounce MX record
2. **Add the records.** Put them in the DNS of study-pods.org: Vercel → Domains, or wherever the domain is managed. Wait until Resend says Verified.
3. **Add DMARC.** It's a TXT record on `_dmarc.study-pods.org`, for example `v=DMARC1; p=none; rua=mailto:<your address>`. Start with `p=none`; tighten it after a few weeks of clean reports.
4. **Create an API key.** Resend → API Keys: one key with sending access for this domain only. Keep it out of the repo and out of chat.
5. **Point Supabase at it.** Authentication → Emails → SMTP Settings → enable custom SMTP:
   - Host `smtp.resend.com`, port `465`, username `resend`, password: the API key.
   - Sender email `no-reply@study-pods.org`, sender name `Study Pods`.
6. **Raise the limit.** Authentication → Rate Limits → set emails per hour so a whole class can log in at once (for example 100). The per-address limits still stop abuse.
7. **Test.** Run the checks in section 4.

## 2. Templates and subjects

Authentication → Emails → Templates:

| Template | Subject | Body |
|---|---|---|
| Magic link or OTP | `Study Pods ログインコード / Login code` | `magic-link.html` |
| Confirm sign up | `Study Pods へようこそ / Welcome` | `confirm-signup.html` |

Paste the whole file into the body: the comment at the top is harmless.

**Template variables:**
- `{{ .Token }}`: the code
- `{{ .TokenHash }}`, `{{ .SiteURL }}`, `{{ .RedirectTo }}`: the button, which goes to the app's `/auth/confirm`

## 3. Settings to match the text

Authentication → Sign In / Providers → Email:
- **Email OTP expiration: `900` seconds (15 minutes).** Both templates say 15分 / 15 minutes. If you choose another value, change those words in both files and paste them again.
- **Email OTP length: 6.** The login screen expects 6 digits.

## 4. Check after any change

Use test accounts only (`private.allowed_test_emails`), never a student's.

1. **Gmail and Outlook.** Log in with a test address in each.
   - The mail arrives within a minute and not in spam.
   - The subject has no code, and the notification preview shows no code.
2. **Headers.** Open the message's headers ("Show original" in Gmail). Look for `spf=pass`, `dkim=pass` and `dmarc=pass`.
3. **The code.** It works on the login screen and is refused after 15 minutes.
4. **The button.** It logs in on a phone browser.
5. **Home-screen app on iPhone.** The code works there; the button opens Safari instead, as the email says.
6. **Reading on a phone.**
   - The code's blue box and the button are easy to read in Japanese and English.
   - No Japanese line breaks in the middle of a word; each English line sits right under its Japanese.
   - The mark shows, or with images blocked, the email still reads well without it.
