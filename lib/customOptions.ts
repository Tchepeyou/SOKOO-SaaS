export const CUSTOM_OPTION_VALUE = "__custom__";
export const NEW_PRODUCT_OPTION_VALUE = "__new_product__";

export const DEFAULT_PRODUCT_CATEGORIES: string[] = [
  "Alimentation",
  "Boisson",
  "Hygiène",
  "Beauté & Cosmétiques",
  "Mode & Vêtements",
  "Électronique",
  "Quincaillerie",
  "Services",
];

export const DEFAULT_BUSINESS_SECTORS: string[] = [
  "Alimentation & Supermarché",
  "Beauté & Cosmétiques",
  "Boutique de Mode & Vêtements",
  "Quincaillerie & Matériaux",
  "Électronique & Électroménager",
  "Pharmacie & Santé",
  "Restauration & Boissons",
  "Prestations de Services",
];

const LEGACY_SECTOR_MAP: Record<string, string> = {
  alimentation: "Alimentation & Supermarché",
  mode: "Boutique de Mode & Vêtements",
  quincaillerie: "Quincaillerie & Matériaux",
  electronique: "Électronique & Électroménager",
  pharmacie: "Pharmacie & Santé",
  beaute: "Beauté & Cosmétiques",
  autre: "Autre",
};

export function normalizeSectorLabel(raw?: string | null): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";
  return LEGACY_SECTOR_MAP[trimmed.toLowerCase()] || trimmed;
}

export const DEFAULT_MOVEMENT_MOTIFS: Record<"in" | "out", string[]> = {
  in: [
    "Approvisionnement fournisseur",
    "Retour client",
    "Ajustement d'inventaire",
    "Transfert de stock",
  ],
  out: [
    "Vente directe",
    "Casse / Perte / Péremption",
    "Consommation interne",
    "Transfert de stock",
    "Ajustement d'inventaire",
  ],
};

export const DEFAULT_PAYMENT_METHODS: string[] = [
  "Espèces",
  "Mobile Money",
  "Carte",
];

/**
 * Fusionne une liste de valeurs par défaut avec des valeurs dynamiques déjà saisies
 * par le client (sans doublons, insensible à la casse), en excluant le mot générique "Autre".
 */
export function mergeUniqueOptions(
  defaults: string[],
  existingValues: Array<string | null | undefined>
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];

  const push = (val?: string | null) => {
    if (!val) return;
    const cleaned = val.trim();
    if (!cleaned || cleaned.toLowerCase() === "autre") return;
    const key = cleaned.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(cleaned);
    }
  };

  defaults.forEach(push);
  existingValues.forEach(push);
  return result;
}
