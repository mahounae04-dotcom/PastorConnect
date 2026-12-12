
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const { supabase, supabaseAdmin } = require("./supabase");
const { connecterPasteur, verifierPasteur } = require("./auth");

const app = express();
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

    if (error || !data || !data.user) {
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
    console.error("Erreur lors de la vérification du pasteur :", error.message);

    return res.status(500).json({
      message: "Erreur lors de la vérification."
    });
  }
}

app.use(express.json());

app.use(cors({
  origin: [
    "https://pastorconnect-eight.vercel.app",
    "http://localhost:5500",
    "http://127.0.0.1:5500"
  ]
}));

// Vérification du serveur
app.get("/", (req, res) => {
  res.json({
    message: "Serveur PastorConnect fonctionne !"
  });
});

// Récupérer les disponibilités publiques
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

    return res.status(200).json(data);

  } catch (error) {
    console.error("Erreur serveur :", error.message);

    return res.status(500).json({
      message: "Une erreur interne est survenue."
    });
  }
});

// Connexion du pasteur
app.post("/api/pasteur/connexion", async (req, res) => {
  try {
    const { email, password } = req.body || {};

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

    if (error || !data || !data.user || !data.session) {
      return res.status(401).json({
        message: "Identifiants incorrects."
      });
    }

    return res.status(200).json({
      message: "Connexion réussie.",
      user: {
        id: data.user.id,
        email: data.user.email
      },
      session: data.session
    });

  } catch (error) {
    console.error("Erreur de connexion du pasteur :", error.message);

    return res.status(500).json({
      message: "Une erreur interne est survenue."
    });
  }
});

// Profil du pasteur
app.get("/api/pasteur/profil", protegerEspacePasteur, (req, res) => {
  return res.status(200).json({
    message: "Accès autorisé.",
    pasteur: {
      id: req.pasteur.id,
      email: req.pasteur.email
    }
  });
});

// Consulter les demandes de rendez-vous
app.get(
  "/api/pasteur/rendezvous",
  protegerEspacePasteur,
  async (req, res) => {
    try {
      const { data, error } = await supabaseAdmin
        .from("rendezvous")
        .select("*")
        .order("id", { ascending: false });

      if (error) {
        console.error("Erreur Supabase lors de la lecture des demandes :", error.message);

        return res.status(500).json({
          message: "Impossible de récupérer les demandes."
        });
      }

      return res.status(200).json(data);

    } catch (error) {
      console.error("Erreur serveur lors de la lecture des demandes :", error.message);

      return res.status(500).json({
        message: "Une erreur interne est survenue."
      });
    }
  }
);

// Accepter une demande de rendez-vous
app.put(
  "/api/pasteur/rendezvous/:id/accepter",
  protegerEspacePasteur,
  async (req, res) => {
    try {
      const id = Number(req.params.id);
      const { debut, fin } = req.body || {};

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
          message: "Les dates du rendez-vous sont invalides."
        });
      }

      // Vérifier que la demande existe et est en attente
      const { data: demande, error: erreurDemande } = await supabaseAdmin
        .from("rendezvous")
        .select("id, statut")
        .eq("id", id)
        .maybeSingle();

      if (erreurDemande) {
        console.error("Erreur lecture demande :", erreurDemande.message);
        return res.status(500).json({
          message: "Impossible de vérifier cette demande."
        });
      }

      if (!demande) {
        return res.status(404).json({
          message: "Demande introuvable."
        });
      }

      if (demande.statut !== "en_attente") {
        return res.status(409).json({
          message: "Cette demande a déjà été traitée."
        });
      }

      // Vérifier que le créneau appartient à une disponibilité
      const { data: disponibilites, error: erreurDisponibilites } =
        await supabaseAdmin
          .from("disponibilites")
          .select("id")
          .eq("disponible", true)
          .lte("debut", dateDebut.toISOString())
          .gte("fin", dateFin.toISOString())
          .limit(1);

      if (erreurDisponibilites) {
        console.error("Erreur disponibilités :", erreurDisponibilites.message);
        return res.status(500).json({
          message: "Impossible de vérifier les disponibilités."
        });
      }

      if (!disponibilites || disponibilites.length === 0) {
        return res.status(400).json({
          message: "Ce créneau ne correspond pas à une disponibilité."
        });
      }

      // La contrainte PostgreSQL empêche les chevauchements
      const { data, error } = await supabaseAdmin
        .from("rendezvous")
        .update({
          date_rendezvous: dateDebut.toISOString(),
          date_fin_rendezvous: dateFin.toISOString(),
          statut: "accepte"
        })
        .eq("id", id)
        .eq("statut", "en_attente")
        .select()
        .maybeSingle();

      if (error) {
        if (error.code === "23P01") {
          return res.status(409).json({
            message: "Ce créneau est déjà occupé par un autre rendez-vous."
          });
        }

        console.error("Erreur acceptation :", error.message);
        return res.status(500).json({
          message: "Impossible d'accepter cette demande."
        });
      }

      if (!data) {
        return res.status(409).json({
          message: "Cette demande a déjà été traitée."
        });
      }

      return res.status(200).json({
        message: "Rendez-vous accepté avec succès.",
        rendezvous: data
      });

    } catch (error) {
      console.error("Erreur serveur acceptation :", error.message);
      return res.status(500).json({
        message: "Une erreur interne est survenue."
      });
    }
  }
);

 // Refuser une demande de rendez-vous
app.put(
  "/api/pasteur/rendezvous/:id/refuser",
  protegerEspacePasteur,
  async (req, res) => {
    try {
      const id = Number(req.params.id);

      if (!Number.isSafeInteger(id) || id <= 0) {
        return res.status(400).json({
          message: "Identifiant de demande invalide."
        });
      }

      const { data, error } = await supabaseAdmin
        .from("rendezvous")
        .update({
          statut: "refuse"
        })
        .eq("id", id)
        .eq("statut", "en_attente")
        .select()
        .maybeSingle();

      if (error) {
        console.error("Erreur lors du refus :", error.message);

        return res.status(500).json({
          message: "Impossible de refuser cette demande."
        });
      }

      if (!data) {
        return res.status(409).json({
          message: "Demande introuvable ou déjà traitée."
        });
      }

      return res.status(200).json({
        message: "Demande refusée avec succès.",
        rendezvous: data
      });

    } catch (error) {
      console.error("Erreur serveur lors du refus :", error.message);

      return res.status(500).json({
        message: "Une erreur interne est survenue."
      });
    }
  }
);

// Enregistrer une demande de rendez-vous
app.post("/api/rendezvous", async (req, res) => {
  try {
    const {
      nom_fidele,
      whatsapp,
      moyen_notification
    } = req.body || {};

    if (
      typeof nom_fidele !== "string" ||
      typeof whatsapp !== "string" ||
      typeof moyen_notification !== "string" ||
      !nom_fidele.trim() ||
      !whatsapp.trim() ||
      !["whatsapp", "sms"].includes(moyen_notification)
    ) {
      return res.status(400).json({
        message: "Le nom, le numéro de téléphone et le moyen de notification sont obligatoires ou invalides."
      });
    }

    const { error } = await supabase
      .from("rendezvous")
      .insert({
        nom_fidele: nom_fidele.trim(),
        whatsapp: whatsapp.trim(),
        moyen_notification: moyen_notification
      });

    if (error) {
      console.error(
        "Erreur Supabase lors de l'enregistrement :",
        error.message
      );

      return res.status(500).json({
        message: "Impossible d'enregistrer la demande."
      });
    }

    return res.status(201).json({
      message: "Demande de rendez-vous enregistrée."
    });

  } catch (error) {
    console.error(
      "Erreur serveur lors de l'enregistrement :",
      error.message
    );

    return res.status(500).json({
      message: "Une erreur interne est survenue."
    });
  }
});

// Récupérer les disponibilités futures du pasteur
app.get(
  "/api/pasteur/disponibilites",
  protegerEspacePasteur,
  async (req, res) => {
    try {
      const { data, error } = await supabaseAdmin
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
  }
);

// Ajouter une disponibilité du pasteur
app.post(
  "/api/pasteur/disponibilites",
  protegerEspacePasteur,
  async (req, res) => {
    try {
      const { debut, fin } = req.body || {};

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

      const { data, error } = await supabaseAdmin
        .from("disponibilites")
        .insert({
          debut: dateDebut.toISOString(),
          fin: dateFin.toISOString(),
          disponible: true
        })
        .select()
        .single();

      if (error) {
        console.error("Erreur Supabase lors de l'ajout :", {
          message: error.message,
          code: error.code,
          details: error.details,
          hint: error.hint
        });

        return res.status(500).json({
          message: "Impossible d'ajouter cette disponibilité."
        });
      }

      return res.status(201).json({
        message: "Disponibilité ajoutée avec succès.",
        disponibilite: data
      });

    } catch (error) {
      console.error("Erreur serveur lors de l'ajout :", error.message);

      return res.status(500).json({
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
      const { debut, fin } = req.body || {};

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

      const { data, error } = await supabaseAdmin
        .from("disponibilites")
        .update({
          debut: dateDebut.toISOString(),
          fin: dateFin.toISOString()
        })
        .eq("id", id)
        .select()
        .maybeSingle();

      if (error) {
        console.error("Erreur Supabase lors de la modification :", error.message);

        return res.status(500).json({
          message: "Impossible de modifier cette disponibilité."
        });
      }

      if (!data) {
        return res.status(404).json({
          message: "Disponibilité introuvable."
        });
      }

      return res.status(200).json({
        message: "Disponibilité modifiée avec succès.",
        disponibilite: data
      });

    } catch (error) {
      console.error("Erreur serveur lors de la modification :", error.message);

      return res.status(500).json({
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

      const { data, error } = await supabaseAdmin
        .from("disponibilites")
        .delete()
        .eq("id", id)
        .select()
        .maybeSingle();

      if (error) {
        console.error("Erreur Supabase lors de la suppression :", error.message);

        return res.status(500).json({
          message: "Impossible de supprimer cette disponibilité."
        });
      }

      if (!data) {
        return res.status(404).json({
          message: "Disponibilité introuvable."
        });
      }

      return res.status(200).json({
        message: "Disponibilité supprimée avec succès.",
        disponibilite: data
      });

    } catch (error) {
      console.error("Erreur serveur lors de la suppression :", error.message);

      return res.status(500).json({
        message: "Une erreur interne est survenue."
      });
    }
  }
);

// Démarrer le serveur
app.listen(PORT, () => {
  console.log(`Serveur PastorConnect démarré sur le port ${PORT}`);
});
