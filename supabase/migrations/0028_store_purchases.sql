-- Store purchases (Apple in-app purchase, Google Play Billing) share the
-- same per-user entitlement row as Razorpay. A purchase on any channel
-- unlocks the Vault everywhere; current_plan_for() is unchanged.
--
-- subscriptions.provider gains the values 'apple' and 'google'
-- (it is free text, no constraint to alter).

alter table public.subscriptions
  add column if not exists apple_original_transaction_id text,
  add column if not exists google_purchase_token         text,
  add column if not exists store_product_id              text;

-- One store transaction can only ever belong to one Lyfos account.
create unique index if not exists subscriptions_apple_unique
  on public.subscriptions (apple_original_transaction_id)
  where apple_original_transaction_id is not null;
create unique index if not exists subscriptions_google_unique
  on public.subscriptions (google_purchase_token)
  where google_purchase_token is not null;

-- Every store transaction ever verified, including ones that did not change
-- the entitlement (duplicate purchase, refund). Used for refunds, support and
-- idempotency; written only by service-role functions.
create table if not exists public.store_transactions (
  id                    uuid primary key default gen_random_uuid(),
  user_id               uuid not null references auth.users(id) on delete cascade,
  store                 text not null check (store in ('apple','google')),
  store_transaction_id  text not null,   -- Apple originalTransactionId / Google purchaseToken
  product_id            text not null,
  environment           text not null default 'production', -- 'production' | 'sandbox'
  state                 text not null,   -- 'purchased' | 'refunded' | 'revoked' | 'duplicate'
  amount_micros         bigint,
  currency              text,
  payload               jsonb,           -- verified store payload (no secrets)
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  unique (store, store_transaction_id)
);
create index if not exists store_transactions_user_idx on public.store_transactions (user_id, created_at desc);

alter table public.store_transactions enable row level security;
-- No policies on purpose: clients cannot read or write it; only the
-- service role (edge functions) can.

-- Users may read their own store transactions (for the billing screen).
create policy store_transactions_select_own on public.store_transactions
  for select using (auth.uid() = user_id);
