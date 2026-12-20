# School PC Controllers — Dashboard

Web dashboard for the Supabase PC control system: live PC list (heartbeats), screen viewer (JPEG screenshots uploaded to Supabase Storage bucket `screenshots`), and a command console.

## Environment variables

| Variable | Description |
|---|---|
| `SUPABASE_URL` | `https://<project-ref>.supabase.co` |
| `SUPABASE_ANON_KEY` | Supabase anon/publishable key |
| `PC_AGENT_SECRET` | Shared secret matching the `x-pc-secret` RLS policy |
| `DASH_PASSWORD` | Basic-auth password protecting the dashboard (any username) |
| `PORT` | Optional, defaults to `3000` |

## Run locally

```powershell
$env:SUPABASE_URL='https://<ref>.supabase.co'
$env:SUPABASE_ANON_KEY='<anon-key>'
$env:PC_AGENT_SECRET='<secret>'
$env:DASH_PASSWORD='<password>'
node server.js
```

## Deploy on Render

1. Push this folder to a Git repository.
2. Render → New → Blueprint (uses `render.yaml`) or New → Web Service:
   - Runtime: Node
   - Build Command: (empty)
   - Start Command: `node server.js`
   - Plan: Free
3. Set the four environment variables above in the Render service settings.

Free plan services sleep after ~15 minutes of inactivity; the first request wakes them (~30–60 s).
