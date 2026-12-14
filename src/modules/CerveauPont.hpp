// CerveauPont : Omnis Diffusion demande au cerveau local d'OMNIS ce qu'il demandait avant à Claude.
//
// Trois tâches :
//   - « reponse » : rédiger la réponse à un commentaire YouTube (et le classer, dire si elle peut partir seule,
//     relever une idée de vidéo) ;
//   - « visibilite » : proposer un meilleur titre et des tags pour une vidéo de la chaîne perso ;
//   - « bilan » : le bilan quotidien d'un compte (statistiques et commentaires → leçons pour les prochaines vidéos).
// Omnis Diffusion écrit pont/cerveau/<id>.json { schema, id, tache, prompt, eviter[], etat:"attente", le } ;
// OMNIS le traite à sa prochaine courte séance (au plus quelques minutes : la même que celle de l'atelier) et
// réécrit le fichier avec etat "fait" et sortie {…} (ou etat "echec" et erreur). Le texte du prompt est construit
// côté Omnis Diffusion (voix, règles, faits, leçons) : ici, la grammaire impose la forme, et on vérifie le fond.
// Fonctions pures (test : tools/sim/cerveautest.cpp).
#pragma once

#include "modules/ContentPlan.hpp"

#include <nlohmann/json.hpp>

#include <algorithm>
#include <cctype>
#include <functional>
#include <optional>
#include <string>
#include <vector>

namespace companion {

inline constexpr const char* kCerveauReponseGrammar = R"(root ::= "{" ws "\"type\":" ws typ "," ws "\"simple\":" ws bool "," ws "\"reponse\":" ws str "," ws "\"idee_video\":" ws str ws "}"
typ ::= "\"question\"" | "\"question technique\"" | "\"compliment\"" | "\"critique\"" | "\"idee\"" | "\"troll\"" | "\"spam\"" | "\"autre\""
str ::= "\"" ([^"\\\n] | "\\" ["\\/nt]){0,400} "\""
bool ::= "true" | "false"
ws ::= [ \n]{0,4}
)";

inline constexpr const char* kCerveauVisibiliteGrammar = R"(root ::= "{" ws "\"titre\":" ws str "," ws "\"tags\":" ws "[" ws str (ws "," ws str){5,13} ws "]" "," ws "\"pourquoi\":" ws str ws "}"
str ::= "\"" ([^"\\\n] | "\\" ["\\/nt]){1,200} "\""
ws ::= [ \n]{0,4}
)";

inline constexpr const char* kCerveauBilanGrammar = R"(root ::= "{" ws "\"resume\":" ws str "," ws "\"garder\":" ws liste "," ws "\"eviter\":" ws liste "," ws "\"idees\":" ws liste "," ws "\"visibilite\":" ws liste ws "}"
liste ::= "[" ws (str (ws "," ws str){0,4})? ws "]"
str ::= "\"" ([^"\\\n] | "\\" ["\\/nt]){0,240} "\""
ws ::= [ \n]{0,4}
)";

struct CerveauDemande {
    std::string id, tache, prompt;
    std::vector<std::string> eviter;  // formules interdites (en minuscules) : une réécriture si la réponse en contient une
    bool valide = false;
    std::string erreur;
};

inline bool CerveauIdValide(const std::string& id) {
    if (id.empty() || id.size() > 80) return false;
    return std::all_of(id.begin(), id.end(), [](unsigned char c) { return std::isalnum(c) || c == '-' || c == '_'; });
}

inline CerveauDemande LireCerveauDemande(const nlohmann::json& j) {
    CerveauDemande d;
    if (!j.is_object()) return d.erreur = "pas un objet", d;
    auto s = [&](const char* k) { return j.contains(k) && j[k].is_string() ? j[k].get<std::string>() : std::string{}; };
    d.id = s("id"), d.tache = s("tache"), d.prompt = s("prompt");
    if (j.contains("eviter") && j["eviter"].is_array())
        for (const auto& e : j["eviter"])
            if (e.is_string() && !e.get<std::string>().empty() && d.eviter.size() < 40) d.eviter.push_back(e.get<std::string>().substr(0, 60));
    if (!CerveauIdValide(d.id)) d.erreur = "identifiant invalide";
    else if (d.tache != "reponse" && d.tache != "visibilite" && d.tache != "bilan") d.erreur = "tâche inconnue : " + d.tache.substr(0, 30);
    else if (d.prompt.size() < 10) d.erreur = "prompt vide";
    else d.valide = true;
    if (d.prompt.size() > 12000) d.prompt.resize(12000);  // le contexte du petit cerveau est court
    return d;
}

inline std::string CerveauMinuscules(std::string s) {
    for (auto& c : s) c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
    return s;
}

// La première formule interdite trouvée (vide si aucune). Les hashtags comptent aussi.
inline std::string CerveauFormuleInterdite(const std::string& texte, const std::vector<std::string>& eviter) {
    const std::string t = CerveauMinuscules(texte);
    for (const auto& e : eviter)
        if (t.find(CerveauMinuscules(e)) != std::string::npos) return e;
    for (std::size_t i = 0; i + 1 < t.size(); ++i)
        if (t[i] == '#' && (std::isalnum(static_cast<unsigned char>(t[i + 1])) || static_cast<unsigned char>(t[i + 1]) >= 0x80)) return "#hashtag";
    return {};
}

// Lit et contrôle la sortie du cerveau. nullopt : illisible (la demande sera retentée à la séance suivante).
inline std::optional<nlohmann::json> LireCerveauSortie(const CerveauDemande& d, const std::string& out) {
    const auto a = out.find('{'), b = out.rfind('}');
    if (a == std::string::npos || b == std::string::npos || b < a) return std::nullopt;
    nlohmann::json j = nlohmann::json::parse(out.substr(a, b - a + 1), nullptr, false);
    if (j.is_discarded() || !j.is_object()) return std::nullopt;
    auto s = [&](const char* k) { return j.contains(k) && j[k].is_string() ? j[k].get<std::string>() : std::string{}; };
    if (d.tache == "reponse") {
        static const std::vector<std::string> types = {"question", "question technique", "compliment", "critique", "idee", "troll", "spam", "autre"};
        std::string type = s("type");
        if (std::find(types.begin(), types.end(), type) == types.end()) type = "autre";
        std::string rep = s("reponse"), idee = s("idee_video");
        bool simple = j.contains("simple") && j["simple"].is_boolean() && j["simple"].get<bool>();
        // garde-fous : rien qui franchit une ligne rouge ne part, ni ne devient une idée de vidéo
        if (!CrossesLine(rep, {}).empty()) rep.clear(), simple = false;
        if (!TopicProblem(idee).empty()) idee.clear();  // une idée de vidéo passe le même filtre que les sujets
        if (type == "spam" || type == "troll") simple = false, idee.clear();
        if (rep.size() > 280 || rep.empty()) simple = false;
        if (!CerveauFormuleInterdite(rep, d.eviter).empty()) simple = false;
        if (idee.size() > 80) idee.resize(80);
        return nlohmann::json{{"type", type}, {"simple", simple}, {"reponse", rep}, {"idee_video", idee}};
    }
    if (d.tache == "bilan") {
        // une leçon qui franchit une ligne rouge (moquerie d'un groupe, pousser au pire…) est retirée, même si des commentaires la réclament
        nlohmann::json o{{"resume", s("resume").substr(0, 600)}};
        int n = 0;
        for (const char* k : {"garder", "eviter", "idees", "visibilite"}) {
            o[k] = nlohmann::json::array();
            if (j.contains(k) && j[k].is_array())
                for (const auto& x : j[k])
                    if (x.is_string() && x.get<std::string>().size() >= 4 && TopicProblem(x.get<std::string>()).empty() && o[k].size() < 5)
                        o[k].push_back(x.get<std::string>().substr(0, 240)), ++n;
        }
        if (!n && o["resume"].get<std::string>().empty()) return std::nullopt;
        return o;
    }
    // visibilite
    std::string titre = s("titre");
    if (titre.empty() || !CrossesLine(titre, {}).empty()) return std::nullopt;
    if (titre.size() > 100) titre.resize(100);  // YouTube refuse au-delà de 100 caractères
    std::vector<std::string> tags;
    if (j.contains("tags") && j["tags"].is_array())
        for (const auto& t : j["tags"])
            if (t.is_string()) {
                std::string x = t.get<std::string>();
                x.erase(std::remove(x.begin(), x.end(), '#'), x.end());
                while (!x.empty() && x.front() == ' ') x.erase(x.begin());
                if (x.size() >= 2 && x.size() <= 30 && CrossesLine(x, {}).empty() &&
                    std::find_if(tags.begin(), tags.end(), [&](const std::string& y) { return CerveauMinuscules(y) == CerveauMinuscules(x); }) == tags.end())
                    tags.push_back(x);
            }
    if (tags.size() > 12) tags.resize(12);
    std::size_t total = 0;  // YouTube : 500 caractères de tags au total
    for (std::size_t i = 0; i < tags.size(); ++i)
        if ((total += tags[i].size() + 2) > 480) { tags.resize(i); break; }
    return nlohmann::json{{"titre", titre}, {"tags", tags}, {"pourquoi", s("pourquoi").substr(0, 300)}};
}

inline const char* CerveauGrammaire(const CerveauDemande& d) {
    return d.tache == "reponse" ? kCerveauReponseGrammar : d.tache == "bilan" ? kCerveauBilanGrammar : kCerveauVisibiliteGrammar;
}
inline int CerveauMaxTokens(const CerveauDemande& d) { return d.tache == "reponse" ? 220 : d.tache == "bilan" ? 900 : 320; }

inline const char* CerveauSysteme(const CerveauDemande& d) {
    if (d.tache == "bilan") return "Tu fais le bilan d'une chaîne : des leçons courtes et concrètes, tirées des chiffres et des commentaires, sans rien inventer. Tu réponds en JSON, rien d'autre.";
    return d.tache == "reponse"
               ? "Tu réponds aux commentaires d'une chaîne YouTube, comme une vraie personne. Tu réponds en JSON, rien d'autre."
               : "Tu t'occupes de la visibilité d'une chaîne YouTube : titres honnêtes et accrocheurs, tags utiles. Tu réponds en JSON, rien d'autre.";
}

// Traite une demande avec un générateur (le cerveau local en vrai, une fonction de test sinon) :
// un essai, et une réécriture si la réponse contient une formule interdite ou est illisible.
// Renvoie le fichier mis à jour (etat "fait"), ou nullopt si rien n'est lisible (à retenter plus tard).
using CerveauGenerer = std::function<std::optional<std::string>(const std::string& systeme, const std::string& prompt, const char* grammaire, int maxTokens)>;

inline std::optional<nlohmann::json> TraiterCerveau(nlohmann::json fichier, const CerveauGenerer& generer, long long now) {
    const CerveauDemande d = LireCerveauDemande(fichier);
    if (!d.valide) {
        fichier["etat"] = "echec", fichier["erreur"] = d.erreur, fichier["fait_le"] = now;
        return fichier;
    }
    std::optional<nlohmann::json> sortie;
    std::string prompt = d.prompt;
    for (int essai = 0; essai < 2; ++essai) {
        const auto out = generer(CerveauSysteme(d), prompt, CerveauGrammaire(d), CerveauMaxTokens(d));
        auto s = out ? LireCerveauSortie(d, *out) : std::nullopt;
        if (!s) continue;
        sortie = s;
        if (d.tache != "reponse") break;
        const std::string mauvais = CerveauFormuleInterdite((*s)["reponse"].get<std::string>(), d.eviter);
        if (mauvais.empty()) break;
        prompt = d.prompt + "\n\nTa première version sonnait comme un robot : « " + (*s)["reponse"].get<std::string>() +
                 " » (à cause de « " + mauvais + " »). Réécris-la plus naturelle, sans aucune des formules interdites.";
    }
    if (!sortie) return std::nullopt;
    fichier["etat"] = "fait", fichier["sortie"] = *sortie, fichier["fait_le"] = now, fichier["par"] = "omnis";
    return fichier;
}

}  // namespace companion
