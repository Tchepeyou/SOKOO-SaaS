import crypto from "crypto";
import { NextResponse } from "next/server";

function safeBearerMatch(authHeader: string | null, secret: string | undefined): boolean {
  if (!authHeader || !secret) return false;
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(authHeader);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  try {
    // 1. Vérification stricte en temps constant (fail-closed si le secret n'est pas configuré)
    const authHeader = request.headers.get("Authorization");
    if (!safeBearerMatch(authHeader, process.env.SUPABASE_SMS_WEBHOOK_SECRET)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const payload = await request.json();
    const phone = payload?.user?.phone;
    const otpcode = payload?.sms?.otpcode;

    if (!phone || !otpcode) {
      return NextResponse.json({ error: "Payload invalide" }, { status: 400 });
    }

    const apiUsername = process.env.SMS_PROVIDER_USERNAME;
    const apiKey = process.env.SMS_PROVIDER_API_KEY;
    const senderId = process.env.SMS_PROVIDER_SENDER_ID || "SOKOO";

    if (!apiUsername || !apiKey) {
      // Ne JAMAIS logger le code OTP en clair dans les logs serveur
      console.error("[Webhook SMS] Identifiants fournisseur SMS manquants.");
      return NextResponse.json({ error: "Service SMS non configuré" }, { status: 503 });
    }

    const smsText = `Votre code de connexion Sokoo est : ${otpcode}. Il expire dans 5 minutes.`;

    const response = await fetch("https://www.bulksms.cm/api/v1/sendsms", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Basic ${Buffer.from(`${apiUsername}:${apiKey}`).toString("base64")}`,
      },
      body: JSON.stringify({
        sender: senderId,
        message: smsText,
        recipients: [phone],
      }),
    });

    if (!response.ok) {
      console.error("[Webhook SMS] Échec d'envoi fournisseur:", response.status);
      return NextResponse.json({ error: "Failed to send SMS" }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("[Webhook SMS] Erreur interne:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
