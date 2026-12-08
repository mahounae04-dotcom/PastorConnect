
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const supabase = require("./supabase");
const { connecterPasteur, verifierPasteur } = require("./auth");
const app = express();
const { createClient } = require("@supabase/supabase-js");
const PORT = process.env.PORT || 3000;
// Vérifier l'identité du pasteur
async function protegerEspacePasteur(req, res, next) {
  try {
    const authorization = req.headers.authorization;

    if (!authorization || !authorization.startsWith("Bearer ")) {
      return res.status(401).json({
        message: "Authentification requise."
      });
    }

    const token = authorization.substring(7);

    const { data, error } = await verifierPasteur(token);

    if (error || !data.user) {
      return res.status(401).json({
        message: "Session invalide."
      });
    }

    if (data.user.id !== process.env.PASTOR_USER_ID) {
      return res.status(403).json({
        message: "Accès réservé au pasteur."
      });
    }

    req.pasteur = data.user;

    next();

  } catch (error) {
    return res.status(500).json({
      message: "Erreur lors de la vérification."
    });
  }
}

app.use(express.json());
app.use(cors({
  origin: "https://pastorconnect-eight.vercel.app"
}));

// Vérification du serveur
app.get("/", (req, res) => {
  res.json({
    message: "Serveur PastorConnect fonctionne !"
  });
});

// Récupérer les disponibilités
app.get("/api/disponibilites", async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("disponibilites")
      .select("debut, fin")
      .eq("disponible", true)
      .order("debut", { ascending: true });

    if (error) {
      console.error("Erreur Supabase :", error.message);

      return res.status(500).json({
        message: "Impossible de récupérer les disponibilités."
      });
    }

    res.status(200).json(data);

  } catch (error) {
    console.error("Erreur serveur :", error.message);

    res.status(500).json({
      message: "Une erreur interne est survenue."
    });
  }
});

// Connexion du pasteur
app.post("/api/pasteur/connexion", async (req, res) => {
  try {
    const { email, password } = req.body;

    if (
      typeof email !== "string" ||
      typeof password !== "string" ||
      !email.trim() ||
      !password
    ) {
      return res.status(400).json({
        message: "Adresse e-mail et mot de passe obligatoires."
      });
    }

    const { data, error } = await connecterPasteur(
      email.trim(),
      password
    );

    if (error) {
      return res.status(401).json({
        message: "Identifiants incorrects."
      });
    }

    res.status(200).json({
      message: "Connexion réussie.",
      user: {
        id: data.user.id,
        email: data.user.email
      },
      session: data.session
    });

  } catch (error) {
    console.error("Erreur de connexion du pasteur.");

    res.status(500).json({
      message: "Une erreur interne est survenue."
    });
  }
});
// Profil du pasteur (route protégée)
app.get("/api/pasteur/profil", protegerEspacePasteur, (req, res) => {
  res.status(200).json({
    message: "Accès autorisé.",
    pasteur: {
      id: req.pasteur.id,
      email: req.pasteur.email
    }
  });
});
// Consulter les demandes de rendez-vous du pasteur
app.get(
  "/api/pasteur/rendezvous",
  protegerEspacePasteur,
  async (req, res) => {
    try {
      // Créer un client Supabase utilisant le jeton du pasteur
      const supabasePasteur = createClient(
        process.env.SUPABASE_URL,
        process.env.SUPABASE_ANON_KEY,
        {
          global: {
            headers: {
              Authorization: req.headers.authorization
            }
          }
        }
      );

      // Récupérer les demandes
      const { data, error } = await supabasePasteur
        .from("rendezvous")
        .select("*")
        .order("id", { ascending: false });

      if (error) {
        console.error("Erreur Supabase lors de la lecture des demandes.");

        return res.status(500).json({
          message: "Impossible de récupérer les demandes."
        });
      }

      res.status(200).json(data);

    } catch (error) {
      console.error("Erreur serveur lors de la lecture des demandes.");

      res.status(500).json({
        message: "Une erreur interne est survenue."
      });
    }
  }
);
// Enregistrer une demande de rendez-vous
app.post("/api/rendezvous", async (req, res) => {
  try {
    const { nom_fidele, whatsapp } = req.body;

    if (
      typeof nom_fidele !== "string" ||
      typeof whatsapp !== "string" ||
      !nom_fidele.trim() ||
      !whatsapp.trim()
    ) {
      return res.status(400).json({
        message: "Le nom et le numéro WhatsApp sont obligatoires."
      });
    }

    const { error } = await supabase
      .from("rendezvous")
      .insert({
        nom_fidele: nom_fidele.trim(),
        whatsapp: whatsapp.trim()
      });

    if (error) {
      console.error("Erreur Supabase lors de l'enregistrement.");

      return res.status(500).json({
        message: "Impossible d'enregistrer la demande."
      });
    }

    res.status(201).json({
      message: "Demande de rendez-vous enregistrée."
    });

  } catch (error) {
    console.error("Erreur serveur lors de l'enregistrement.");

    res.status(500).json({
      message: "Une erreur interne est survenue."
    });
  }
});

// Démarrer le serveur
app.listen(PORT, () => {
  console.log(`Serveur PastorConnect démarré sur le port ${PORT}`);
});
