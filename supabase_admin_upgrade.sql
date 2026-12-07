-- ============================================================================
-- SOKOO SaaS — Admin Synchronization, Real Settings, Notifications & Realtime
-- ============================================================================

-- 1. Enrich subscriptions table with real payment metadata (non-breaking)
ALTER TABLE public.subscriptions
  ADD COLUMN IF NOT EXISTS amount integer,
  ADD COLUMN IF NOT EXISTS payment_provider text,
  ADD COLUMN IF NOT EXISTS paid_at timestamptz,
  ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();

-- 2. Create real persistent admin_settings table (singleton row id = 1)
CREATE TABLE IF NOT EXISTS public.admin_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  require_2fa boolean NOT NULL DEFAULT false,
  notify_new_signups boolean NOT NULL DEFAULT true,
  notify_payment_alerts boolean NOT NULL DEFAULT true,
  notify_new_tickets boolean NOT NULL DEFAULT true,
  trial_days integer NOT NULL DEFAULT 14,
  maintenance_mode boolean NOT NULL DEFAULT false,
  starter_price integer NOT NULL DEFAULT 5000,
  business_price integer NOT NULL DEFAULT 15000,
  enterprise_price integer NOT NULL DEFAULT 50000,
  password_updated_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.admin_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.admin_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Platform admins can read admin_settings" ON public.admin_settings;
CREATE POLICY "Platform admins can read admin_settings"
  ON public.admin_settings FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.platform_admins WHERE id = auth.uid()));

DROP POLICY IF EXISTS "Platform admins can update admin_settings" ON public.admin_settings;
CREATE POLICY "Platform admins can update admin_settings"
  ON public.admin_settings FOR UPDATE
  USING (EXISTS (SELECT 1 FROM public.platform_admins WHERE id = auth.uid()));

-- 3. Create real admin_notifications table
CREATE TABLE IF NOT EXISTS public.admin_notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL DEFAULT 'system', -- 'payment' | 'signup' | 'ticket' | 'alert' | 'system'
  title text NOT NULL,
  message text NOT NULL,
  link text,
  is_read boolean NOT NULL DEFAULT false,
  metadata jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Platform admins can read admin_notifications" ON public.admin_notifications;
CREATE POLICY "Platform admins can read admin_notifications"
  ON public.admin_notifications FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.platform_admins WHERE id = auth.uid()));

DROP POLICY IF EXISTS "Platform admins can update admin_notifications" ON public.admin_notifications;
CREATE POLICY "Platform admins can update admin_notifications"
  ON public.admin_notifications FOR UPDATE
  USING (EXISTS (SELECT 1 FROM public.platform_admins WHERE id = auth.uid()));

DROP POLICY IF EXISTS "Platform admins can delete admin_notifications" ON public.admin_notifications;
CREATE POLICY "Platform admins can delete admin_notifications"
  ON public.admin_notifications FOR DELETE
  USING (EXISTS (SELECT 1 FROM public.platform_admins WHERE id = auth.uid()));

-- 4. Allow platform admins to read real-time changes on core tables via RLS
DROP POLICY IF EXISTS "Platform admins can read all organizations" ON public.organizations;
CREATE POLICY "Platform admins can read all organizations"
  ON public.organizations FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.platform_admins WHERE id = auth.uid()));

DROP POLICY IF EXISTS "Platform admins can read all subscriptions" ON public.subscriptions;
CREATE POLICY "Platform admins can read all subscriptions"
  ON public.subscriptions FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.platform_admins WHERE id = auth.uid()));

DROP POLICY IF EXISTS "Platform admins can read all profiles" ON public.profiles;
CREATE POLICY "Platform admins can read all profiles"
  ON public.profiles FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.platform_admins WHERE id = auth.uid()));

DROP POLICY IF EXISTS "Platform admins can read all products" ON public.products;
CREATE POLICY "Platform admins can read all products"
  ON public.products FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.platform_admins WHERE id = auth.uid()));

DROP POLICY IF EXISTS "Platform admins can read all sales" ON public.sales;
CREATE POLICY "Platform admins can read all sales"
  ON public.sales FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.platform_admins WHERE id = auth.uid()));

-- 5. Automatic DB triggers for real-time admin notifications
CREATE OR REPLACE FUNCTION public.notify_admin_on_org_created()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  should_notify boolean;
BEGIN
  SELECT notify_new_signups INTO should_notify FROM public.admin_settings WHERE id = 1;
  IF COALESCE(should_notify, true) THEN
    INSERT INTO public.admin_notifications (type, title, message, link, metadata)
    VALUES (
      'signup',
      'Nouvelle boutique inscrite',
      'L''organisation "' || COALESCE(NEW.name, 'Sans nom') || '" vient de s''inscrire sur Sokoo.',
      '/admin/clients',
      jsonb_build_object('organization_id', NEW.id, 'organization_name', NEW.name)
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_admin_org_created ON public.organizations;
CREATE TRIGGER trg_notify_admin_org_created
  AFTER INSERT ON public.organizations
  FOR EACH ROW EXECUTE FUNCTION public.notify_admin_on_org_created();

CREATE OR REPLACE FUNCTION public.notify_admin_on_subscription_active()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  org_name text;
  plan_amount integer;
  should_notify boolean;
BEGIN
  IF NEW.status = 'active' AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'active') THEN
    SELECT notify_payment_alerts INTO should_notify FROM public.admin_settings WHERE id = 1;
    IF COALESCE(should_notify, true) THEN
      SELECT name INTO org_name FROM public.organizations WHERE id = NEW.organization_id;
      plan_amount := COALESCE(
        NEW.amount,
        CASE LOWER(COALESCE(NEW.plan, ''))
          WHEN 'starter' THEN 5000
          WHEN 'business' THEN 15000
          WHEN 'enterprise' THEN 50000
          ELSE 0
        END
      );
      INSERT INTO public.admin_notifications (type, title, message, link, metadata)
      VALUES (
        'payment',
        'Paiement d''abonnement confirmé',
        COALESCE(org_name, 'Une boutique') || ' a activé le forfait ' || INITCAP(COALESCE(NEW.plan, 'starter')) || ' (' || plan_amount || ' FCFA).',
        '/admin/subscriptions',
        jsonb_build_object('subscription_id', NEW.id, 'organization_id', NEW.organization_id, 'plan', NEW.plan, 'amount', plan_amount)
      );
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_admin_sub_active ON public.subscriptions;
CREATE TRIGGER trg_notify_admin_sub_active
  AFTER INSERT OR UPDATE ON public.subscriptions
  FOR EACH ROW EXECUTE FUNCTION public.notify_admin_on_subscription_active();

CREATE OR REPLACE FUNCTION public.notify_admin_on_ticket_created()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  org_name text;
  should_notify boolean;
BEGIN
  SELECT notify_new_tickets INTO should_notify FROM public.admin_settings WHERE id = 1;
  IF COALESCE(should_notify, true) THEN
    SELECT name INTO org_name FROM public.organizations WHERE id = NEW.organization_id;
    INSERT INTO public.admin_notifications (type, title, message, link, metadata)
    VALUES (
      'ticket',
      'Nouveau ticket support',
      COALESCE(org_name, 'Un client') || ' : ' || COALESCE(NEW.subject, 'Demande d''assistance'),
      '/admin/support',
      jsonb_build_object('ticket_id', NEW.id, 'organization_id', NEW.organization_id)
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_admin_ticket_created ON public.support_tickets;
CREATE TRIGGER trg_notify_admin_ticket_created
  AFTER INSERT ON public.support_tickets
  FOR EACH ROW EXECUTE FUNCTION public.notify_admin_on_ticket_created();

-- 6. Enable Supabase Realtime for live Admin Dashboard synchronization
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'organizations',
    'subscriptions',
    'profiles',
    'products',
    'sales',
    'support_tickets',
    'ticket_messages',
    'admin_notifications',
    'admin_settings'
  ]
  LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = tbl
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
    END IF;
  END LOOP;
END $$;
