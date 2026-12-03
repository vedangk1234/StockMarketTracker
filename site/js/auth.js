import { supabase } from "./supabaseClient.js";

export async function signInWithGoogle() {
  await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: window.location.href.split("#")[0] },
  });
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
  if (error) return null;
  return data;
}

export async function saveProfile(userId, prefs) {
  const { error } = await supabase
    .from("profiles")
    .update({ ...prefs, updated_at: new Date().toISOString() })
    .eq("id", userId);
  return !error;
}
