# ADR 0003: Database-enforced, profile-based authorization

- Status: Accepted
- Date: 2026-12-12

## Decision
- Roles live in `public.profiles` and are written only by an administrator (service role in M1
  seeding). No custom JWT claims or `user_metadata` roles are used.
- RLS policies call `private.current_staff_role()`, a parameterless SECURITY DEFINER function that
  returns the caller's role only when the profile is active. This avoids recursive profile policies
  and makes deactivation and role changes take effect on the next query.
- `anon` gets no table privileges. `authenticated` gets SELECT on M1 read tables only. Writes are
  impossible through the Data API in M1. Future write paths should be narrow SECURITY DEFINER RPCs
  or server-side transactions with explicit checks, added per milestone.
- Guard triggers protect invariants (profile role/activation, immutable generated results,
  append-only history) independently of grants.

## Trade-offs
- A small per-statement cost (one indexed profile lookup, cached via `(select ...)` initplans).
- Practice admins can read all staff profiles. Other roles see only their own.
