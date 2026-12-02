const { createClient } = require("@supabase/supabase-js");

// Créer un client dédié à l'authentification
const supabaseAuth = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_ANON_KEY,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      detectSessionInUrl: false
    }
  }
);

// Fonction de connexion du pasteur
async function connecterPasteur(email, password) {
  const { data, error } = await supabaseAuth.auth.signInWithPassword({
    email,
    password
  });

  return { data, error };
}

// Exporter la fonction
module.exports = {
  connecterPasteur
};