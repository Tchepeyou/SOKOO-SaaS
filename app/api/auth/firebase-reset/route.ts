import { NextResponse } from "next/server";
import { getAdminAuth } from "@/lib/firebase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const idToken = typeof body?.idToken === "string" ? body.idToken : "";
    const newPassword = typeof body?.newPassword === "string" ? body.newPassword : "";

    if (!idToken || newPassword.length < 6 || newPassword.length > 128) {
      return NextResponse.json(
        { error: "Données invalides (mot de passe de 6 caractères minimum requis)." },
        { status: 400 }
      );
    }

    // 1. Vérifier le token cryptographiquement avec Firebase Admin (checkRevoked = true)
    const adminAuth = getAdminAuth();
    const decodedToken = await adminAuth.verifyIdToken(idToken, true);
    const phone_number = decodedToken.phone_number;

    // Vérifier la fraîcheur de l'OTP (max 10 minutes)
    const authTimeSec = Number(decodedToken.auth_time || 0);
    if (!authTimeSec || Date.now() / 1000 - authTimeSec > 600) {
      return NextResponse.json(
        { error: "Session OTP expirée. Veuillez demander un nouveau code SMS." },
        { status: 401 }
      );
    }

    if (!phone_number) {
      return NextResponse.json(
        { error: "Numéro de téléphone introuvable dans le jeton." },
        { status: 400 }
      );
    }

    const adminSupabase = createAdminClient();

    // 2. Chercher l'utilisateur dans Supabase
    const { data: profile } = await adminSupabase
      .from("profiles")
      .select("id")
      .eq("phone", phone_number)
      .single();

    if (!profile?.id) {
      return NextResponse.json(
        { error: "Aucun compte associé à ce numéro." },
        { status: 404 }
      );
    }

    // 3. Mettre à jour son mot de passe
    const { error: updateError } = await adminSupabase.auth.admin.updateUserById(profile.id, {
      password: newPassword,
      phone_confirm: true,
    });

    if (updateError) {
      console.error("Erreur mise à jour mdp:", updateError);
      return NextResponse.json(
        { error: "Erreur lors de la mise à jour du mot de passe." },
        { status: 500 }
      );
    }

    // 4. Connecter l'utilisateur pour générer les cookies de session
    const supabaseClient = createClient();
    const pseudoEmail = `${phone_number.replace("+", "")}@sokoo.app`;
    const { error: signInError } = await supabaseClient.auth.signInWithPassword({
      email: pseudoEmail,
      password: newPassword,
    });

    if (signInError) {
      console.error("Erreur SignIn Supabase post-reset:", signInError);
      return NextResponse.json(
        { error: "Mot de passe modifié, veuillez vous connecter manuellement." },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Erreur Firebase Reset:", error);
    return NextResponse.json(
      { error: "Impossible de réinitialiser le mot de passe. Vérifiez votre code SMS." },
      { status: 401 }
    );
  }
}
