#pragma once
// Tes validations, vues et données depuis le launcher d'OMNIS.
//
//   pont/validations.json            : ce qui attend ta réponse (écrit par Omnis Diffusion à chaque passage) ;
//   pont/reponses/<id>__<etape>.json : ta réponse donnée dans le launcher (Omnis Diffusion la prend, l'applique et
//                                      l'efface ; si Diffusion est fermé, elle attend là) ;
//   pont/conversations/<id>.html     : la conversation de la vidéo (Claude, OMNIS, Gemini, tes réponses), écrite
//                                      par Omnis Diffusion ; le launcher l'ouvre dans ton navigateur.
//
// Logique pure (chemins et fichiers), testée par tools/sim/validationtest.cpp.

#include <chrono>
#include <filesystem>
#include <fstream>
#include <regex>
#include <string>
#include <vector>

#include <nlohmann/json.hpp>

namespace companion::validations {

struct Attente {
    std::string id, titre, etape;
    long long depuis = 0;
};

inline bool IdValide(const std::string& id) {
    static const std::regex re(R"(^[\w.-]{1,80}$)");
    return std::regex_match(id, re);
}
inline bool EtapeValide(const std::string& e) {
    return e == "script" || e == "visuels" || e == "generation" || e == "montage" || e == "publication";
}
inline bool ReponseValide(const std::string& r) { return r == "ok" || r == "sans" || r == "non"; }
// « Sans visuels » n'a de sens qu'à ces deux étapes.
inline bool SansPossible(const std::string& etape) { return etape == "visuels" || etape == "generation"; }

inline std::filesystem::path FichierReponse(const std::filesystem::path& pont, const std::string& id, const std::string& etape) {
    return pont / "reponses" / (id + "__" + etape + ".json");
}

// Ce qui attend ta réponse, sans ce à quoi tu as déjà répondu depuis le launcher (Diffusion ne l'a pas encore pris).
inline std::vector<Attente> Lire(const std::filesystem::path& pont) {
    std::vector<Attente> out;
    std::ifstream f(pont / "validations.json", std::ios::binary);
    if (!f) return out;
    nlohmann::json j;
    try {
        j = nlohmann::json::parse(f);
    } catch (...) {
        return out;
    }
    if (!j.is_object() || !j.contains("attente") || !j["attente"].is_array()) return out;
    std::error_code ec;
    for (const auto& a : j["attente"]) {
        if (!a.is_object()) continue;
        Attente v{a.value("id", std::string{}), a.value("titre", std::string{}), a.value("etape", std::string{}), 0};
        if (a.contains("depuis") && a["depuis"].is_number()) v.depuis = a["depuis"].get<long long>();
        if (!IdValide(v.id) || !EtapeValide(v.etape)) continue;
        if (std::filesystem::exists(FichierReponse(pont, v.id, v.etape), ec)) continue;
        if (v.titre.size() > 240) {  // sans couper un caractère UTF-8 en deux
            size_t n = 240;
            while (n > 0 && (static_cast<unsigned char>(v.titre[n]) & 0xC0) == 0x80) --n;
            v.titre.resize(n);
        }
        out.push_back(std::move(v));
    }
    return out;
}

// Ta réponse, écrite d'un coup (fichier temporaire puis renommage). Faux si un champ est invalide.
inline bool Repondre(const std::filesystem::path& pont, const std::string& id, const std::string& etape, const std::string& rep,
                     long long maintenant) {
    if (!IdValide(id) || !EtapeValide(etape) || !ReponseValide(rep)) return false;
    if (rep == "sans" && !SansPossible(etape)) return false;
    std::error_code ec;
    std::filesystem::create_directories(pont / "reponses", ec);
    const auto f = FichierReponse(pont, id, etape);
    auto tmp = f;
    tmp += ".tmp";
    {
        std::ofstream o(tmp, std::ios::binary | std::ios::trunc);
        if (!o) return false;
        o << nlohmann::json{{"schema", "omnis-pont/1"}, {"id", id}, {"etape", etape}, {"rep", rep}, {"par", "launcher"}, {"le", maintenant}}.dump();
        if (!o) return false;
    }
    std::filesystem::rename(tmp, f, ec);
    return !ec;
}

// La conversation d'une vidéo, si Omnis Diffusion l'a déjà écrite.
inline std::filesystem::path Conversation(const std::filesystem::path& pont, const std::string& id) {
    if (!IdValide(id)) return {};
    std::error_code ec;
    const auto f = pont / "conversations" / (id + ".html");
    return std::filesystem::exists(f, ec) ? f : std::filesystem::path{};
}

// La question posée dans le launcher, courte.
inline const char* Question(const std::string& etape) {
    if (etape == "script") return "Commencer le travail sur cette idée ?";
    if (etape == "visuels") return "Préparer les visuels (faits par OMNIS ou trouvés sur Internet) ?";
    if (etape == "generation") return "Envoyer les prompts acceptés chez Google ?";
    if (etape == "montage") return "Monter la vidéo ?";
    if (etape == "publication") return "Publier la vidéo ?";
    return "";
}

}  // namespace companion::validations
