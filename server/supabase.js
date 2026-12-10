
const { createClient } = require("@supabase/supabase-js");

// Configuration Supabase
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_ANON_KEY;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

// Vérifier les paramètres
if (!supabaseUrl || !supabaseKey || !supabaseServiceRoleKey) {
  throw new Error("Configuration Supabase incomplète.");
}

// Client public : authentification et opérations publiques
const supabase = createClient(supabaseUrl, supabaseKey);

// Client administrateur : opérations sécurisées côté serveur
const supabaseAdmin = createClient(
  supabaseUrl,
  supabaseServiceRoleKey,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false
    }
  }
);

module.exports = {
  supabase,
  supabaseAdmin
};
