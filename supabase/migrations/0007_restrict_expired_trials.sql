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
      where o.id = org_id and (o.created_at + interval '14 days') < now()
    )
  )
$$;

-- Mise à jour des politiques RLS pour PRODUCTS
drop policy if exists "owner and manager can write products" on products;

create policy "owner and manager can insert products"
on products for insert with check (
  organization_id = (select organization_id from public.profiles where id = auth.uid())
  and (select role from public.profiles where id = auth.uid()) in ('owner', 'manager')
  and not public.is_organization_expired(organization_id)
);

create policy "owner and manager can update products"
on products for update using (
  organization_id = (select organization_id from public.profiles where id = auth.uid())
  and (select role from public.profiles where id = auth.uid()) in ('owner', 'manager')
) with check (
  not public.is_organization_expired(organization_id)
);

create policy "owner and manager can delete products"
on products for delete using (
  organization_id = (select organization_id from public.profiles where id = auth.uid())
  and (select role from public.profiles where id = auth.uid()) in ('owner', 'manager')
);

-- Mise à jour des politiques RLS pour STOCK MOVEMENTS
drop policy if exists "employees create movements in their location" on stock_movements;

create policy "employees create movements in their location"
on stock_movements for insert with check (
  organization_id = (select organization_id from public.profiles where id = auth.uid())
  and not public.is_organization_expired(organization_id)
  and (
    (select role from public.profiles where id = auth.uid()) in ('owner', 'manager')
    or product_id in (
      select id from products
      where location_id = (select location_id from public.profiles where id = auth.uid())
    )
  )
);
