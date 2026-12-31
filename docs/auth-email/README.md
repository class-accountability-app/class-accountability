# Login emails

The two emails Supabase Auth sends: `magic-link.html` (every login) and `confirm-signup.html` (a student's first login). Both carry the 6-digit code and a button. They use the soft pastel brand of `docs/brand.md` (redone 2026-12-17; before that they used the notebook look).

**Bilingual.** Every part is in Japanese with its English right under it, in smaller grey type: heading, instructions, code box, button, tip and safety lines. One email serves both groups, since Supabase sends the same template to everyone. Japanese lines break only between phrases (each phrase is an unbreakable `inline-block` span), so a phone never splits a word; mail apps that ignore this just wrap as usual.

When you edit one, change the Japanese and English of a pair together, make the same change in the other file, and look at both at 390 px wide before pasting.

The templates live in the Supabase dashboard; these files are their source. When one changes here, paste it there too.

**Never in an email:**
- anything about the student, not even their own address (Supabase's deliverability advice; the footer used to say who it was sent to, removed 2026-12-17).

---

## 1. Send from our own domain (do this before the pilot)

Supabase's built-in sender is for testing only.
- **Team only:** it delivers only to addresses on the Supabase project's team, so students get no email at all until custom SMTP is on.
- **Rate limit:** it allows only a handful of emails per hour for the whole project (see the current number under Authentication → Rate Limits).
- **Spam:** its mail often lands in university spam folders.

A class logging in during one lesson would hit that limit. Send through a mail service instead, from `no-reply@study-pods.org`.

**Resend** is one way. Its free plan (3,000 emails a month, 100 a day) is enough for testing and a small class, not for a big class's first day (section 5); Amazon SES or Postmark work the same way.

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
6. **Raise the limit.** Authentication → Rate Limits → set emails per hour so a whole class can log in at once (for example 100). The per-address limits still stop abuse. What a class needs: section 5.
7. **Test.** Run the checks in section 4.

## 2. Templates and subjects

Authentication → Emails → Templates:

| Template | Subject | Body |
|---|---|---|
| Magic link or OTP | `ログインコード / Login code: {{ .Token }}` | `magic-link.html` |
| Confirm sign up | `ログインコード / Login code: {{ .Token }}` | `confirm-signup.html` |

Paste the whole file into the body: the comment at the top is harmless.

**Why the code is in the subject** (the author's choice, 2026-12-31): from iOS 26 on, an iPhone reads a code out of the notification of apps such as Gmail and offers it above the keyboard. A mail's notification shows the sender, the subject and the first line, so the code has to be there. "code" stands right before it, and both emails have the same subject because either can be the one with the code. The other side of it: on a phone that shows notifications in full while locked, someone who picks it up can read a code that works for 15 minutes. To undo it, take `: {{ .Token }}` out of both subjects.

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
   - The subject and the notification show the code.
2. **Headers.** Open the message's headers ("Show original" in Gmail). Look for `spf=pass`, `dkim=pass` and `dmarc=pass`.
3. **The code above the keyboard.** On an iPhone with iOS 26 or later, with Gmail's notifications on: ask for a code, stay on the login page and tap the field. The code is offered when the notification comes. It isn't while Gmail itself is open, because then no notification comes.
4. **The code.** It works on the login screen and is refused after 15 minutes.
5. **The button.** It logs in on a phone browser.
6. **Home-screen app on iPhone.** The code works there; the button opens Safari instead, as the email says.
7. **Reading on a phone.**
   - The code's blue box and the button are easy to read in Japanese and English.
   - No Japanese line breaks in the middle of a word; each English line sits right under its Japanese.
   - The mark shows, or with images blocked, the email still reads well without it.

## 5. Before a class's first day

Everyone logs in within the same few minutes, often on one campus Wi-Fi. Three limits then count. Values as seen in the two dashboards on 2026-12-30:

| Limit | Where | Now | For a class of 50 |
|---|---|---|---|
| Emails a day | Resend → Settings → Usage | 100 (free plan) | 150: needs the paid plan, which has no daily limit |
| Emails an hour, whole project | Supabase → Authentication → Rate Limits, "sending emails" | 100 | 150 |
| Requests in 5 minutes **from one IP address**, counted apart for asking for a code and for entering it | The same page, "sign-ups … sign-ins (OTP, magic link)" and "token verifications" | 30 and 30 | 150 and 150 |

**How many emails:** count three for each student. One is the first login, one is the installed iPhone app (it has its own login, apart from Safari), one is a resend or a second device. Two classes that start on the same day add up.

**The address limit is the first one a class meets.** A campus Wi-Fi often sends everyone out through one address, so with 30 the 31st student within five minutes is refused. Mobile data has another address.

A week before:

- [ ] Resend: on the paid plan if students × 3 is over 100. Look at the plan a few days ahead, not in the morning of the lesson.
- [ ] Supabase: the three numbers above are at least students × 3 (emails an hour) and 150 (both address limits). Some projects report that a burst of more than 30 at once is still refused; the student's message then says to wait or use mobile data.
- [ ] Ask the teacher to share the class link the day before, so part of the class has logged in already.

After that week, put the address limits back to 30: they slow down someone guessing codes.

**What a student reads** (`loginErrorKeyFor` in `lib/errors.ts`):

| Cause | Supabase's answer | Message |
|---|---|---|
| Address limit | 429 `over_request_rate_limit` | `networkBusy`: wait a few minutes or use mobile data |
| Hourly limit | 429 `over_email_send_rate_limit`, "email rate limit exceeded" | `loginEmailDown`: no emails right now, tell the teacher |
| Daily limit at Resend, or an outage | 500 (the browser can't see why) | `loginEmailDown` |
| Two codes within 60 seconds | 429 `over_email_send_rate_limit`, "… after 42 seconds" | `resendTooSoon`: wait a minute |

The health check doesn't see any of these: it sends no email.

## 6. The bot check (Cloudflare Turnstile)

Asking for a code sends an email and makes an account. Without a check, a script can use up the day's emails and lock everyone out. The code is in the app but off until these steps are done, **in this order**: turned on in Supabase first, nobody could log in.

1. **Cloudflare** (free account) → Turnstile → Add widget. Mode: Managed. Hostnames: `study-pods.org`, `www.study-pods.org`, and `localhost` to try it on your own computer. It gives a site key (public) and a secret key.
2. **Vercel** → Settings → Environment Variables → `NEXT_PUBLIC_TURNSTILE_SITE_KEY` = the **site key**. Redeploy: the key goes in when the site is built.
3. **Check:** log in on the live site. It works as before. In DevTools → Network, the request `otp` has a `captcha_token` in its body. No token: stop here.
4. **Supabase** → Authentication → Bot and Abuse Protection → Enable CAPTCHA protection → Turnstile → the **secret key**. It goes straight there, never into chat or the repo.
5. **Check** `docs/smoke-test.md` 1.1d right away.

**To turn it off** (students can't log in, or Cloudflare is down): switch it off in Supabase first. That alone is enough.

A preview address on Vercel isn't in the widget's hostnames, so login fails there while the check is on in Supabase. Add its hostname in Cloudflare if you need it.

A failed check is `captcha_failed` from Supabase and `botCheckFailed` in the app: reload, or turn off the ad blocker for this page.
