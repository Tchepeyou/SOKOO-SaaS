import { createAdminClient } from "@/lib/supabase/admin";
import ProductsTableClient from "./ProductsTableClient";

export const metadata = {
  title: "Produits Globaux | Sokoo Admin",
};

export default async function AdminProductsPage({
  searchParams,
}: {
  searchParams?: { [key: string]: string | string[] | undefined };
}) {
  const supabase = createAdminClient();
  const initialQuery = typeof searchParams?.q === "string" ? searchParams.q : "";

  const { data: products } = await supabase
    .from("products")
    .select(
      `
      id,
      name,
      category,
      unit_price,
      barcode,
      is_active,
      created_at,
      organization_id,
      organizations (
        id,
        name
      )
    `
    )
    .order("created_at", { ascending: false });

  return (
    <ProductsTableClient
      initialProducts={products || []}
      initialQuery={initialQuery}
    />
  );
}
