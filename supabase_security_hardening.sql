-- ============================================================================
-- SOKOO SaaS — Full Database Security Hardening (Strict Multi-Tenant RLS)
-- ============================================================================

-- 1. Drop ALL dangerous overly-permissive legacy policies (allowed anon/cross-org!)
DROP POLICY IF EXISTS "Allow all operations for authenticated users" ON public.locations;
DROP POLICY IF EXISTS "Allow all operations for authenticated users" ON public.organizations;
DROP POLICY IF EXISTS "Allow all operations for authenticated users" ON public.products;
DROP POLICY IF EXISTS "Allow all operations for authenticated users" ON public.profiles;
DROP POLICY IF EXISTS "Allow all operations for authenticated users" ON public.sales;
DROP POLICY IF EXISTS "Allow all operations for authenticated users" ON public.stock_movements;

-- 2. Harden helper function is_organization_expired (SECURITY DEFINER + checks current_period_end + trial_days)
CREATE OR REPLACE FUNCTION public.is_organization_expired(org_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT (
    NOT EXISTS (
      SELECT 1
      FROM public.subscriptions s
      WHERE s.organization_id = org_id
        AND s.status = 'active'
        AND (s.current_period_end IS NULL OR s.current_period_end > now())
    )
    AND EXISTS (
      SELECT 1
      FROM public.organizations o
      WHERE o.id = org_id
        AND (
          o.created_at + make_interval(days => COALESCE((SELECT trial_days FROM public.admin_settings WHERE id = 1), 14))
        ) < now()
    )
  );
$$;

-- 3. Enforce RLS on current_stock view (security_invoker = true)
ALTER VIEW public.current_stock SET (security_invoker = true);

-- 4. Lock down PROFILES (prevent role escalation & cross-org hijacking!)
DROP POLICY IF EXISTS "users can update their own profile" ON public.profiles;
CREATE POLICY "users can update own safe profile fields"
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (id = auth.uid())
  WITH CHECK (
    id = auth.uid()
    AND role IS NOT DISTINCT FROM public.user_role()
    AND organization_id IS NOT DISTINCT FROM public.user_organization_id()
  );

-- 5. Lock down SALES (strict multi-tenant)
DROP POLICY IF EXISTS "org members can read sales" ON public.sales;
DROP POLICY IF EXISTS "org members can insert sales" ON public.sales;
DROP POLICY IF EXISTS "org members can update sales" ON public.sales;

CREATE POLICY "org members can read sales"
  ON public.sales
  FOR SELECT
  TO authenticated
  USING (organization_id = public.user_organization_id());

CREATE POLICY "org members can insert sales"
  ON public.sales
  FOR INSERT
  TO authenticated
  WITH CHECK (
    organization_id = public.user_organization_id()
    AND COALESCE(public.user_role(), '') <> 'blocked'
    AND NOT public.is_organization_expired(organization_id)
  );

CREATE POLICY "org members can update sales"
  ON public.sales
  FOR UPDATE
  TO authenticated
  USING (organization_id = public.user_organization_id())
  WITH CHECK (
    organization_id = public.user_organization_id()
    AND COALESCE(public.user_role(), '') <> 'blocked'
    AND NOT public.is_organization_expired(organization_id)
  );

-- 6. Lock down STOCK_MOVEMENTS (allow idempotent upsert for org members on non-expired orgs)
DROP POLICY IF EXISTS "org members can update movements" ON public.stock_movements;
CREATE POLICY "org members can update movements"
  ON public.stock_movements
  FOR UPDATE
  TO authenticated
  USING (organization_id = public.user_organization_id())
  WITH CHECK (
    organization_id = public.user_organization_id()
    AND COALESCE(public.user_role(), '') <> 'blocked'
    AND NOT public.is_organization_expired(organization_id)
  );

-- 7. Lock down PRODUCTS (ensure update/insert/delete also support Admin/Superviseur roles safely)
DROP POLICY IF EXISTS "owner and manager can insert products" ON public.products;
DROP POLICY IF EXISTS "owner and manager can update products" ON public.products;
DROP POLICY IF EXISTS "owner and manager can delete products" ON public.products;

CREATE POLICY "owner and manager can insert products"
  ON public.products
  FOR INSERT
  TO authenticated
  WITH CHECK (
    organization_id = public.user_organization_id()
    AND public.user_role() = ANY (ARRAY['owner', 'manager', 'Admin', 'Superviseur'])
    AND NOT public.is_organization_expired(organization_id)
  );

CREATE POLICY "owner and manager can update products"
  ON public.products
  FOR UPDATE
  TO authenticated
  USING (
    organization_id = public.user_organization_id()
    AND public.user_role() = ANY (ARRAY['owner', 'manager', 'Admin', 'Superviseur'])
  )
  WITH CHECK (
    organization_id = public.user_organization_id()
    AND public.user_role() = ANY (ARRAY['owner', 'manager', 'Admin', 'Superviseur'])
    AND NOT public.is_organization_expired(organization_id)
  );

CREATE POLICY "owner and manager can delete products"
  ON public.products
  FOR DELETE
  TO authenticated
  USING (
    organization_id = public.user_organization_id()
    AND public.user_role() = ANY (ARRAY['owner', 'manager', 'Admin', 'Superviseur'])
  );

-- 8. Lock down LOCATIONS (owner-only writes, org-scoped reads)
DROP POLICY IF EXISTS "owner can insert locations" ON public.locations;
DROP POLICY IF EXISTS "owner can delete locations" ON public.locations;
DROP POLICY IF EXISTS "owner can update locations" ON public.locations;

CREATE POLICY "owner can insert locations"
  ON public.locations
  FOR INSERT
  TO authenticated
  WITH CHECK (
    organization_id = public.user_organization_id()
    AND public.user_role() = ANY (ARRAY['owner', 'Admin'])
  );

CREATE POLICY "owner can update locations"
  ON public.locations
  FOR UPDATE
  TO authenticated
  USING (
    organization_id = public.user_organization_id()
    AND public.user_role() = ANY (ARRAY['owner', 'Admin'])
  )
  WITH CHECK (
    organization_id = public.user_organization_id()
    AND public.user_role() = ANY (ARRAY['owner', 'Admin'])
  );

CREATE POLICY "owner can delete locations"
  ON public.locations
  FOR DELETE
  TO authenticated
  USING (
    organization_id = public.user_organization_id()
    AND public.user_role() = ANY (ARRAY['owner', 'Admin'])
  );

-- 9. Subscriptions: org members can READ their org's active plan (so employees/managers see lock/plan state),
--    while ZERO client write policies exist (only service_role webhooks/admin can write).
DROP POLICY IF EXISTS "owner can read subscriptions" ON public.subscriptions;
CREATE POLICY "org members can read subscriptions"
  ON public.subscriptions
  FOR SELECT
  TO authenticated
  USING (organization_id = public.user_organization_id());
