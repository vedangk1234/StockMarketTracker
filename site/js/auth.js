import { supabase } from "./supabaseClient.js";

export async function signInWithGoogle() {
  // Clear any stale OAuth/flow state so a polluted localStorage (e.g. from a
  // prior failed attempt) can't poison the new handshake.
  try {
    Object.keys(localStorage)
      .filter((k) => k.startsWith("sb-"))
      .forEach((k) => localStorage.removeItem(k));
  } catch (_) {}
  await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: window.location.href.split("#")[0] },
  });
}

// On return from Google, Supabase puts the tokens in the URL hash. If the
// client's stored flow-state is stale it refuses to consume them and appends
// `?error=bad_oauth_state`. Recover by setting the session straight from the
// hash tokens, then scrub the URL. Safe no-op when there's no token in the URL.
export async function recoverSessionFromUrl() {
  const hash = window.location.hash.replace(/^#/, "");
  const params = new URLSearchParams(hash);
  const access_token = params.get("access_token");
  const refresh_token = params.get("refresh_token");
  let recovered = false;
  if (access_token && refresh_token) {
    const { error } = await supabase.auth.setSession({ access_token, refresh_token });
    recovered = !error;
  }
  if (window.location.hash || /[?&]error=/.test(window.location.search)) {
    history.replaceState(null, "", window.location.pathname);
  }
  return recovered;
}

export async function signOut() {
  await supabase.auth.signOut();
}

export async function getSession() {
  const { data } = await supabase.auth.getSession();
  return data.session;
}

export function onAuth(cb) {
  supabase.auth.onAuthStateChange((_event, session) => cb(session));
}

export async function loadProfile(userId) {
  const { data, error } = await supabase
    .from("profiles")
    .select("chart_overlays, decision_indicators, combine_method, onboarded")
    .eq("id", userId)
    .single();
  if (error) { console.warn("[loadProfile] error:", error.message); return null; }
  console.log("[loadProfile] loaded:", data);
  return data;
}

export async function saveProfile(userId, prefs) {
  // Upsert (not update): if the signup trigger never created the row, an
  // update would match nothing and silently save nothing — so onboarding
  // would repeat forever. Upsert creates or updates the row keyed by id.
  const { error } = await supabase
    .from("profiles")
    .upsert({ id: userId, ...prefs, updated_at: new Date().toISOString() }, { onConflict: "id" });
  if (error) console.error("[saveProfile] FAILED:", error.message, error);
  else console.log("[saveProfile] OK", prefs);
  return !error;
}
