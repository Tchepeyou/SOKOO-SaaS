/**
 * Module d'intégration de l'API de Paiement Chariow pour SOKOO SaaS.
 * Documentation : https://chariow.dev / https://api.chariow.com/v1
 */

const CHARIOW_BASE_URL = process.env.CHARIOW_API_URL || "https://api.chariow.com/v1";

export interface ChariowCheckoutRequest {
  product_id?: string;
  plan_id?: string;
  name?: string;
  description?: string;
  amount: number;
  currency?: string;
  customer: {
    email: string;
    name?: string;
    phone?: string;
    country_code?: string;
  };
  success_url: string;
  cancel_url: string;
  metadata?: Record<string, any>;
}

export class ChariowClient {
  private apiKey: string;
  private baseUrl: string;

  constructor(apiKey?: string, baseUrl?: string) {
    this.apiKey = apiKey || process.env.CHARIOW_API_KEY || "";
    this.baseUrl = baseUrl || CHARIOW_BASE_URL;
  }

  isConfigured(): boolean {
    return Boolean(this.apiKey && this.apiKey !== "mock" && !this.apiKey.startsWith("mock_"));
  }

  resolveProductId(planId?: string): string {
    const key = (planId || "starter").toLowerCase();
    if (key === "business") return process.env.CHARIOW_PRODUCT_BUSINESS || "prd_2s2s06kt";
    if (key === "enterprise") return process.env.CHARIOW_PRODUCT_ENTERPRISE || "prd_beb34ymj";
    return process.env.CHARIOW_PRODUCT_STARTER || "prd_65xtc00f";
  }

  resolvePlanFromProductId(productId?: string | null): string | null {
    if (!productId) return null;
    const starterId = process.env.CHARIOW_PRODUCT_STARTER || "prd_65xtc00f";
    const businessId = process.env.CHARIOW_PRODUCT_BUSINESS || "prd_2s2s06kt";
    const enterpriseId = process.env.CHARIOW_PRODUCT_ENTERPRISE || "prd_beb34ymj";

    if (productId === enterpriseId) return "enterprise";
    if (productId === businessId) return "business";
    if (productId === starterId) return "starter";
    return null;
  }

  async createCheckout(params: ChariowCheckoutRequest): Promise<{ url?: string; id?: string; error?: string }> {
    if (!this.isConfigured()) {
      return {
        error: "La passerelle de paiement Chariow n'est pas configurée (CHARIOW_API_KEY manquante).",
      };
    }

    try {
      const fullName = (params.customer.name || "Client Sokoo").trim();
      const nameParts = fullName.split(" ");
      const firstName = nameParts[0] || "Client";
      const lastName = nameParts.slice(1).join(" ") || "Sokoo";

      let phoneObj: { number: string; country_code: string } = {
        number: "0197000000",
        country_code: "BJ",
      };

      if (params.customer.phone) {
        let phoneNum = params.customer.phone.replace(/[^0-9]/g, "");
        let determinedCountryCode = params.customer.country_code || "BJ";

        if (phoneNum.startsWith("229") && phoneNum.length > 8) {
          phoneNum = phoneNum.substring(3);
          determinedCountryCode = "BJ";
        } else if (phoneNum.startsWith("237") && phoneNum.length > 9) {
          phoneNum = phoneNum.substring(3);
          determinedCountryCode = "CM";
        } else if (phoneNum.length === 9 && phoneNum.startsWith("6")) {
          determinedCountryCode = "CM";
        }

        phoneObj = {
          number: phoneNum,
          country_code: determinedCountryCode,
        };
      }

      const productId = params.product_id || this.resolveProductId(params.plan_id);

      const payload: Record<string, any> = {
        product_id: productId,
        email: params.customer.email,
        first_name: firstName,
        last_name: lastName,
        redirect_url: params.success_url,
        payment_currency: params.currency || "XOF",
        custom_metadata: {
          ...params.metadata,
          plan_id: params.plan_id,
          expected_amount: params.amount,
          cancel_url: params.cancel_url,
        },
        phone: phoneObj,
      };

      let response = await fetch(`${this.baseUrl}/checkout`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify(payload),
      });

      let data = await response.json();

      const errorMsg = data.message || (data.errors ? JSON.stringify(data.errors) : null) || data.error;
      if (!response.ok && errorMsg && typeof errorMsg === "string" && errorMsg.includes("Invalid phone number")) {
        payload.phone = { number: "0197000000", country_code: "BJ" };
        response = await fetch(`${this.baseUrl}/checkout`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${this.apiKey}`,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify(payload),
        });
        data = await response.json();
      }

      if (!response.ok) {
        console.error("[Chariow API Error]", response.status, data);
        const finalErrorMsg =
          data.message ||
          (data.errors ? JSON.stringify(data.errors) : null) ||
          data.error ||
          "Erreur lors de la communication avec Chariow";
        return { error: finalErrorMsg };
      }

      const url =
        data.data?.payment?.checkout_url ||
        data.payment?.checkout_url ||
        data.data?.checkout_url ||
        data.data?.url ||
        data.url ||
        data.checkout_url;

      if (!url) {
        console.error("[Chariow SDK] URL introuvable dans la réponse:", data);
        return { error: "URL de paiement non retournée par Chariow" };
      }

      const purchaseId =
        data.data?.purchase?.id ||
        data.purchase?.id ||
        data.data?.sale?.id ||
        data.data?.id ||
        data.id;

      return { url, id: purchaseId };
    } catch (error: any) {
      console.error("[Chariow SDK Error]", error);
      return { error: error.message || "Erreur de connexion à l'API Chariow" };
    }
  }

  /**
   * Interroge l'API Chariow pour vérifier le statut réel d'une transaction / vente.
   */
  async verifyTransaction(referenceId: string): Promise<{ paid: boolean; status?: string; raw?: any }> {
    if (!this.isConfigured() || !referenceId) {
      return { paid: false };
    }
    try {
      const endpoints = [`${this.baseUrl}/sales/${referenceId}`, `${this.baseUrl}/purchases/${referenceId}`];
      for (const endpoint of endpoints) {
        const res = await fetch(endpoint, {
          headers: {
            Authorization: `Bearer ${this.apiKey}`,
            Accept: "application/json",
          },
          cache: "no-store",
        });
        if (res.ok) {
          const data = await res.json();
          const status = (
            data.data?.status ||
            data.data?.payment?.status ||
            data.status ||
            ""
          ).toLowerCase();
          const paid = ["completed", "paid", "succeeded", "approved", "active"].includes(status);
          return { paid, status, raw: data };
        }
      }
    } catch (e) {
      console.error("[Chariow verifyTransaction] Error:", e);
    }
    return { paid: false };
  }

  /**
   * Vérifie la signature HMAC SHA-256 d'un webhook Chariow.
   */
  verifyWebhookSignature(payload: string, signature: string, secret?: string): boolean {
    const webhookSecret = secret || process.env.CHARIOW_WEBHOOK_SECRET;
    if (!webhookSecret || webhookSecret === "chariow_wh_secret_placeholder") {
      return process.env.NODE_ENV !== "production";
    }
    if (!signature) return false;

    try {
      const crypto = require("crypto");
      const normalizedSig = signature.replace(/^sha256=/i, "").trim();
      const computedHex = crypto.createHmac("sha256", webhookSecret).update(payload).digest("hex");
      const a = Buffer.from(normalizedSig);
      const b = Buffer.from(computedHex);
      if (a.length !== b.length) return false;
      return crypto.timingSafeEqual(a, b);
    } catch (e) {
      console.error("[Chariow Webhook] Erreur vérification signature", e);
      return false;
    }
  }
}

export const chariow = new ChariowClient();
