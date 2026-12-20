// =========================================================
// TitanShelf — Supabase Cloud Connection
// =========================================================

const SUPABASE_URL = "https://rmydmituoevurgywioku.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_eScbZnKMupKXjySOE_ulRw_4SFu-ZPe";

// Make sure the Supabase CDN script loaded before creating the client
if (window.supabase) {
  window.supabaseClient = window.supabase.createClient(
    SUPABASE_URL,
    SUPABASE_ANON_KEY
  );
} else {
  console.error("Supabase library failed to load. Check your internet connection.");
}