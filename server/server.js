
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
      console.log(
  "Jeton transmis présent :",
  Boolean(req.headers.authorization)
);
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
// Récupérer les disponibilités futures du pasteur
app.get("/api/pasteur/disponibilites", protegerEspacePasteur, async (req, res) => {
  try {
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

    const { data, error } = await supabasePasteur
      .from("disponibilites")
      .select("id, debut, fin, disponible")
      .eq("disponible", true)
      .gte("debut", new Date().toISOString())
      .order("debut", { ascending: true });

    if (error) {
      console.error("Erreur récupération disponibilités :", error.message);

      return res.status(500).json({
        message: "Impossible de récupérer les disponibilités."
      });
    }

    return res.status(200).json(data);

  } catch (error) {
    console.error("Erreur serveur :", error.message);

    return res.status(500).json({
      message: "Une erreur interne est survenue."
    });
  }
});
// Ajouter une disponibilité du pasteur
app.post(
  "/api/pasteur/disponibilites",
  protegerEspacePasteur,
  async (req, res) => {
    try {
      const { debut, fin } = req.body;

      // Vérifier les dates
      const dateDebut = new Date(debut);
      const dateFin = new Date(fin);

      if (
        !debut ||
        !fin ||
        Number.isNaN(dateDebut.getTime()) ||
        Number.isNaN(dateFin.getTime()) ||
        dateDebut >= dateFin
      ) {
        return res.status(400).json({
          message: "Les dates de disponibilité sont invalides."
        });
      }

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

      // Enregistrer la disponibilité
      const { data, error } = await supabasePasteur
        .from("disponibilites")
        .insert({
          debut: dateDebut.toISOString(),
          fin: dateFin.toISOString(),
          disponible: true
        })
        .select()
        .single();
console.error("Erreur Supabase détaillée :", {
  message: error.message,
  code: error.code,
  details: error.details,
  hint: error.hint
});
      if (error) {
  console.error(
    "Erreur Supabase lors de l'ajout de la disponibilité :",
    error.message
  );

  return res.status(500).json({
    message: error.message
  });
}

      res.status(201).json({
        message: "Disponibilité ajoutée avec succès.",
        disponibilite: data
      });

    } catch (error) {
      console.error("Erreur serveur lors de l'ajout de la disponibilité.");

      res.status(500).json({
        message: "Une erreur interne est survenue."
      });
    }
  }
);
// Modifier une disponibilité du pasteur
app.put(
  "/api/pasteur/disponibilites/:id",
  protegerEspacePasteur,
  async (req, res) => {
    try {
      const id = Number(req.params.id);
      const { debut, fin } = req.body;

      const dateDebut = new Date(debut);
      const dateFin = new Date(fin);

      if (
        !Number.isSafeInteger(id) ||
        id <= 0 ||
        !debut ||
        !fin ||
        Number.isNaN(dateDebut.getTime()) ||
        Number.isNaN(dateFin.getTime()) ||
        dateDebut >= dateFin
      ) {
        return res.status(400).json({
          message: "Les informations de modification sont invalides."
        });
      }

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

      // Modifier uniquement les dates
      const { data, error } = await supabasePasteur
        .from("disponibilites")
        .update({
          debut: dateDebut.toISOString(),
          fin: dateFin.toISOString()
        })
        .eq("id", id)
        .select()
        .single();

      if (error) {
        console.error("Erreur Supabase lors de la modification.");

        return res.status(500).json({
          message: "Impossible de modifier cette disponibilité."
        });
      }

      res.status(200).json({
        message: "Disponibilité modifiée avec succès.",
        disponibilite: data
      });

    } catch (error) {
      console.error("Erreur serveur lors de la modification.");

      res.status(500).json({
        message: "Une erreur interne est survenue."
      });
    }
  }
);
// Supprimer une disponibilité du pasteur
app.delete(
  "/api/pasteur/disponibilites/:id",
  protegerEspacePasteur,
  async (req, res) => {
    try {
      const id = Number(req.params.id);

      if (!Number.isSafeInteger(id) || id <= 0) {
        return res.status(400).json({
          message: "Identifiant de disponibilité invalide."
        });
      }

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

      // Supprimer la disponibilité
      const { data, error } = await supabasePasteur
        .from("disponibilites")
        .delete()
        .eq("id", id)
        .select()
        .single();

      if (error) {
        console.error("Erreur Supabase lors de la suppression.");

        return res.status(500).json({
          message: "Impossible de supprimer cette disponibilité."
        });
      }

      res.status(200).json({
        message: "Disponibilité supprimée avec succès.",
        disponibilite: data
      });

    } catch (error) {
      console.error("Erreur serveur lors de la suppression.");

      res.status(500).json({
        message: "Une erreur interne est survenue."
      });
    }
  }
);
// Démarrer le serveur
app.listen(PORT, () => {
  console.log(`Serveur PastorConnect démarré sur le port ${PORT}`);
});
