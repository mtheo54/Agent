#pragma once
// StudioReprise : la vidéo qu'OMNIS est en train d'écrire, gardée sur le disque à chaque étape (idée choisie, faits
// vérifiés, meilleur script). Si tu touches au PC pendant sa séance (elle est coupée net), la séance suivante reprend
// là où il en était au lieu de repartir de zéro. Logique pure, testée hors Windows (tools/sim/reprisetest.cpp).
//
// Une reprise vaut 48 h. Après 3 reprises sans finir, la vidéo est abandonnée (elle ne bloque pas les suivantes).

#include <nlohmann/json.hpp>

#include <filesystem>
#include <fstream>
#include <sstream>
#include <string>
#include <vector>

namespace companion::studio {

struct Reprise {
    bool ok = false;
    std::string source, ideeId, sujetLibre, format, recherche, cartonId, scriptBrut;
    nlohmann::json choix = nlohmann::json::object();  // l'expérience du labo (levier -> bras)
    nlohmann::json refait;                            // la vidéo ratée à refaire, s'il y en a une
    double cible = 0;
    std::vector<std::string> problemes;               // ce qui reste à corriger dans le meilleur script
    long long debut = 0;                              // première écriture
    int reprises = 0;                                 // séances déjà reprises sur cette vidéo
};

inline constexpr long long kDureeReprise = 48 * 3600;
inline constexpr int kReprisesMax = 3;

inline nlohmann::json VersJson(const Reprise& r) {
    return {{"schema", "omnis-reprise/1"}, {"source", r.source}, {"ideeId", r.ideeId}, {"sujetLibre", r.sujetLibre}, {"format", r.format},
            {"recherche", r.recherche}, {"cartonId", r.cartonId}, {"scriptBrut", r.scriptBrut}, {"choix", r.choix},
            {"refait", r.refait}, {"cible", r.cible}, {"problemes", r.problemes}, {"debut", r.debut}, {"reprises", r.reprises}};
}

// La reprise du fichier si elle est encore bonne (moins de 48 h, moins de 3 reprises, format connu). Compte une reprise de plus.
inline Reprise Lire(const std::filesystem::path& f, long long maintenant) {
    Reprise r;
    std::ifstream in(f, std::ios::binary);
    if (!in) return r;
    std::stringstream ss;
    ss << in.rdbuf();
    const auto j = nlohmann::json::parse(ss.str(), nullptr, false);
    if (!j.is_object() || j.value("schema", "") != "omnis-reprise/1") return r;
    r.source = j.value("source", "");
    r.ideeId = j.value("ideeId", "");
    r.sujetLibre = j.value("sujetLibre", "");
    r.format = j.value("format", "");
    r.recherche = j.value("recherche", "");
    r.cartonId = j.value("cartonId", "");
    r.scriptBrut = j.value("scriptBrut", "");
    if (j.contains("choix") && j["choix"].is_object()) r.choix = j["choix"];
    if (j.contains("refait")) r.refait = j["refait"];
    r.cible = j.value("cible", 0.0);
    if (j.contains("problemes") && j["problemes"].is_array())
        for (const auto& p : j["problemes"])
            if (p.is_string()) r.problemes.push_back(p.get<std::string>());
    r.debut = j.value("debut", 0LL);
    r.reprises = j.value("reprises", 0) + 1;
    r.ok = !r.format.empty() && (!r.ideeId.empty() || !r.sujetLibre.empty()) && maintenant - r.debut >= 0 &&
           maintenant - r.debut < kDureeReprise && r.reprises <= kReprisesMax;
    return r;
}

// Écrit d'un coup (fichier temporaire puis renommage) : une coupure pendant l'écriture ne laisse jamais un fichier à moitié.
inline bool Ecrire(const std::filesystem::path& f, const Reprise& r) {
    auto tmp = f;
    tmp += ".tmp";
    {
        std::ofstream o(tmp, std::ios::binary | std::ios::trunc);
        if (!o) return false;
        o << VersJson(r).dump(1);
        if (!o) return false;
    }
    std::error_code ec;
    std::filesystem::rename(tmp, f, ec);
    return !ec;
}

inline void Effacer(const std::filesystem::path& f) {
    std::error_code ec;
    std::filesystem::remove(f, ec);
}

}  // namespace companion::studio
