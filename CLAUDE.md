# CLAUDE.md

All agent rules for this repository live in [AGENTS.md](AGENTS.md). Read it first. The most
important points:

- Synthetic-data portfolio demo. No real patient data and no compliance claims.
- Milestone-scoped work. M1 (foundation/auth/database) is done. Do not implement later milestones
  unless asked.
- Nuxt 3 is pinned deliberately (EOL risk is documented). Keep `h3@1.15.11` and TypeScript 5.9.
- RLS in PostgreSQL is the authorization layer. Server code queries through the user-scoped client
  from `requireStaff()`. Roles come only from `public.profiles`.
- No privileged Supabase key in the app environment. Scripts get the local key from
  `supabase status` and refuse non-local URLs.
- Verify with: `npm run lint && npm run typecheck && npm test && npm run build`, then
  `npm run db:reset && npm run db:seed && npm run test:integration && npm run db:test && npm run check:secrets`.
- Do not commit, push or create cloud resources without explicit approval.
