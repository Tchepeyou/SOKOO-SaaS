-- Fonction pour vérifier si l'organisation a un essai expiré et aucun abonnement actif
create or replace function public.is_organization_expired(org_id uuid)
returns boolean language sql stable as $$
  select (
    not exists (
      select 1 from public.subscriptions s 
      where s.organization_id = org_id and s.status = 'active'
    )
    and
    exists (
      select 1 from public.organizations o
      where o.id = org_id and coalesce(o.trial_ends_at, o.created_at + interval '14 days') < now()
    )
  )
$$;

-- Mise à jour des politiques RLS pour PRODUCTS
drop policy if exists "owner and manager can write products" on products;

create policy "owner and manager can insert products"
on products for insert with check (
  organization_id = auth.user_organization_id()
  and auth.user_role() in ('owner', 'manager')
  and not public.is_organization_expired(organization_id)
);

create policy "owner and manager can update products"
on products for update using (
  organization_id = auth.user_organization_id()
  and auth.user_role() in ('owner', 'manager')
) with check (
  not public.is_organization_expired(organization_id)
);

create policy "owner and manager can delete products"
on products for delete using (
  organization_id = auth.user_organization_id()
  and auth.user_role() in ('owner', 'manager')
);

-- Mise à jour des politiques RLS pour STOCK MOVEMENTS
drop policy if exists "employees create movements in their location" on stock_movements;

create policy "employees create movements in their location"
on stock_movements for insert with check (
  organization_id = auth.user_organization_id()
  and not public.is_organization_expired(organization_id)
  and (
    auth.user_role() in ('owner', 'manager')
    or product_id in (
      select id from products
      where location_id = auth.user_location_id()
    )
  )
);

-- Note : Les politiques de SELECT restent inchangées pour permettre 
-- un éventuel export de données à l'avenir ou l'affichage de l'historique 
-- si la politique frontend venait à être assouplie.
