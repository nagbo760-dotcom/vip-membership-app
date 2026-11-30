# VIP Membership

This is an installable Progressive Web App (PWA) source project. It is not yet a public live website: it needs your Supabase project and a hosting account.

## Included
- Premium black, gold and white responsive interface
- Welcome page, registration and login
- Member profile and Silver / Gold / Diamond application selection
- Applications start as `pending`
- Admin member list, approve/reject, change membership tier
- One-to-one text chat with realtime refresh
- Supabase Auth, PostgreSQL and Row Level Security starter policies
- PWA manifest and install support in Chrome after HTTPS deployment

## 1. Create the backend
1. Create a project at https://supabase.com/
2. Open SQL Editor and run `supabase/schema.sql`.
3. In Project Settings > API, copy the Project URL and anon/public key.
4. Copy `.env.example` to `.env` and fill in those two values. The anon key is intended for browser use; **never** put the `service_role` secret in `.env` or frontend code.
5. In Authentication > URL Configuration, set the Site URL to your deployed website URL and add that URL to Redirect URLs.
6. For testing, configure email SMTP / email confirmation in Supabase Auth. Keep email confirmation enabled for production.

## 2. Create the first admin
1. Register your own account in the app after deployment.
2. In Supabase Authentication > Users, copy your account UUID.
3. In SQL Editor, run this command with your UUID:
   `update public.profiles set role='admin', membership_status='approved' where id='YOUR_AUTH_USER_UUID';`
4. Sign out and sign back in. Only this manually promoted account is the initial super admin. Do not add a public role selector.

## 3. Run locally
Install Node.js 20 or newer, then in this folder run:
```bash
npm install
npm run dev
```
For a production build:
```bash
npm run build
```

## 4. Publish and install on Android
Deploy the project to a static host such as Vercel or Netlify, add the same `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` environment variables in the host settings, and deploy. Open the resulting HTTPS URL in Chrome on Android, then use Chrome menu > Install app (or Add to Home screen).

## Important current scope
The supplied app has working registration/login, membership review, member administration, and basic realtime text messaging once configured. Image uploads, push notifications, full announcement authoring, password-reset UI, audit log, member suspension/deletion controls, and full read-receipt UI are not implemented in this first build. They need additional backend/storage policies and screens before production use. The SQL policies should be reviewed and tested before inviting real members.
