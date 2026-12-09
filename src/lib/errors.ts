// Traduit les erreurs Supabase et réseau en messages lisibles en français.
// Les fonctions métier renvoient déjà des messages en français (codes P0001,
// PH001 à PH003, 42501) : on les affiche tels quels.

type MaybeError = { code?: string; message?: string; details?: string | null } | null | undefined;

const ENGLISH = /[a-z]+ (violates|does not exist|permission denied|duplicate key|invalid input)/i;

export function errorMessage(error: unknown): string {
  if (!error) return "Une erreur inattendue est survenue.";
  if (typeof error === "string") return error;
  const e = error as MaybeError & { name?: string };
  const message = e?.message ?? "";

  if (e?.name === "TypeError" || /Failed to fetch|NetworkError|Load failed/i.test(message)) {
    return "Connexion impossible. Vérifiez votre accès à Internet puis réessayez.";
  }
  switch (e?.code) {
    case "23505":
      return "Cette valeur existe déjà (code, nom ou code-barres en double).";
    case "23503":
      return "Cet élément est utilisé ailleurs et ne peut pas être modifié ainsi.";
    case "23514":
    case "22P02":
    case "22003":
      return "Une valeur saisie est invalide.";
    case "42501":
      return ENGLISH.test(message) ? "Action non autorisée pour votre rôle ou votre abonnement." : message;
    case "PGRST301":
    case "PGRST303":
      return "Votre session a expiré. Reconnectez-vous.";
  }
  if (/Invalid login credentials/i.test(message)) return "Email ou mot de passe incorrect.";
  if (/Email not confirmed/i.test(message)) return "Confirmez d'abord votre adresse email (lien reçu par email).";
  if (/User already registered/i.test(message)) return "Un compte existe déjà avec cette adresse email.";
  if (/Password should be/i.test(message)) return "Le mot de passe doit contenir au moins 8 caractères.";
  if (/rate limit|too many/i.test(message)) return "Trop de tentatives. Patientez quelques minutes puis réessayez.";
  if (/same.*password/i.test(message)) return "Le nouveau mot de passe doit être différent de l'ancien.";
  if (message && !ENGLISH.test(message) && /[éèàùç]|^[A-ZÀ-Ý][^.]*\.$/.test(message)) return message;
  return "L'opération a échoué. Réessayez ou contactez l'administrateur de la pharmacie.";
}

export function isNetworkError(error: unknown): boolean {
  const e = error as { name?: string; message?: string } | null;
  return !!e && (e.name === "TypeError" || /Failed to fetch|NetworkError|Load failed/i.test(e.message ?? ""));
}
