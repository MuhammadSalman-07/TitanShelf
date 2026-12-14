// =========================================================
// TitanShelf — Supabase Cloud Connection
// =========================================================

// "const" works just like C++ const: these values never change.
const SUPABASE_URL = "https://rmydmituoevurgywioku.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_eScbZnKMupKXjySOE_ulRw_4SFu-ZPe";

// Attaching a variable to "window" makes it global across all JS files,
// similar to declaring a global object in a shared C++ header file.
// The Supabase CDN script creates window.supabase for us automatically.
window.supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_ANON_KEY
);