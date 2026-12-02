
require("dotenv").config();

const express = require("express");
const supabase = require("./supabase");
const { connecterPasteur } = require("./auth");

const app = express();

const PORT = process.env.PORT || 3000;

app.use(express.json());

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

// Démarrer le serveur
app.listen(PORT, () => {
  console.log(`Serveur PastorConnect démarré sur le port ${PORT}`);
});
