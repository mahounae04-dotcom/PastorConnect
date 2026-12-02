const { createClient } = require("@supabase/supabase-js");

// Récupérer les paramètres depuis le fichier .env
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_ANON_KEY;

// Vérifier que les paramètres existent
if (!supabaseUrl || !supabaseKey) {
  throw new Error("Configuration Supabase incomplète.");
}

// Créer le client Supabase
const supabase = createClient(supabaseUrl, supabaseKey);

module.exports = supabase;