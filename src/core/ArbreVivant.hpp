#pragma once
// ArbreVivant : le skill tree d'OMNIS, qui évolue tout seul.
//
// Tous les fichiers de assets/arbre/ sont chargés : video.json (les décisions, parcourues dans l'ordre) et les branches
// de savoir (competences.json…) où chaque compétence a un parent, des mots du domaine, les nœuds de décision où elle
// sert (« pour ») et ce qu'un pro sait. Par-dessus, la mémoire d'OMNIS (arbre_appris.json, dans ses données) :
//   - savoirs   : ce qu'il apprend sur le tas (bilans à 12 h, atelier avec Claude, retours, labo, veille), rangé dans
//                 la bonne compétence, 12 au plus par compétence (les plus anciens laissent la place) ;
//   - stats     : pour chaque règle, combien de vidéos bonnes, moyennes, mauvaises elle a décidées ;
//   - doutes    : une règle qui donne surtout des vidéos ratées est mise en doute et ignorée ; si plus rien ne décide,
//                 le trou part chez Claude, qui propose mieux ;
//   - confirmées: une règle apprise qui marche sur 5 vidéos ;
//   - greffes   : règles proposées par Claude (ou importées), vérifiées avant d'être gardées ;
//   - noeuds    : compétences importées (par exemple l'arbre « vidéo IA » écrit par Gemini), vérifiées aussi.
// Tout est du JSON lisible : on peut relire, corriger ou effacer ce qu'il a appris.

#include "core/Arbre.hpp"
#include "core/TextFr.hpp"

#include <algorithm>
#include <cmath>
#include <filesystem>
#include <fstream>
#include <string>
#include <vector>

#include <nlohmann/json.hpp>

namespace companion {

inline constexpr std::size_t kSavoirsParNoeud = 12;

inline Arbre LoadArbreDossier(const std::filesystem::path& dir) {
    Arbre a = LoadArbre(dir / "video.json");
    if (a.Empty()) return a;
    std::vector<std::filesystem::path> fichiers;
    std::error_code ec;
    for (const auto& e : std::filesystem::directory_iterator(dir, ec))
        if (e.path().extension() == ".json" && e.path().filename() != "video.json") fichiers.push_back(e.path());
    std::ranges::sort(fichiers);
    for (const auto& f : fichiers) {
        std::ifstream in(f, std::ios::binary);
        const auto j = nlohmann::json::parse(in, nullptr, false);
        if (j.is_discarded() || !j.contains("noeuds") || !j["noeuds"].is_array()) continue;
        for (const auto& x : j["noeuds"])
            if (ArbreNoeud n = NoeudDeJson(x); !n.id.empty() && !a.Noeud(n.id)) a.noeuds.push_back(std::move(n));
    }
    return a;
}

inline nlohmann::json ArbreMemoireVide() {
    return {{"schema", kArbreSchema}, {"greffes", nlohmann::json::array()}, {"savoirs", nlohmann::json::array()}, {"stats", nlohmann::json::object()},
            {"doutes", nlohmann::json::array()}, {"confirmees", nlohmann::json::array()}, {"comptees", nlohmann::json::array()},
            {"noeuds", nlohmann::json::array()}, {"importes", nlohmann::json::array()}};
}
inline void ArbreMemoireComplete(nlohmann::json& m) {
    if (!m.is_object()) m = ArbreMemoireVide();
    const nlohmann::json vide = ArbreMemoireVide();
    for (const auto& [k, v] : vide.items())
        if (!m.contains(k) || m[k].type() != v.type()) m[k] = v;
}

inline std::string ArbreCle(const std::string& noeud, const std::string& si) { return noeud + "#" + si; }

namespace arbre_detail {
inline bool TexteSur(const std::string& t, std::size_t min, std::size_t max) {
    if (t.size() < min || t.size() > max) return false;
    const std::string l = LowerFr(t);
    return l.find("http") == std::string::npos && l.find("www.") == std::string::npos;
}
inline bool IdValide(const std::string& id) {
    return !id.empty() && id.size() <= 40 &&
           std::all_of(id.begin(), id.end(), [](char c) { return (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '_' || c == '-'; });
}
inline bool Contient(const nlohmann::json& arr, const std::string& v) {
    for (const auto& x : arr)
        if ((x.is_string() && x.get<std::string>() == v) || (x.is_object() && x.value("cle", std::string{}) == v)) return true;
    return false;
}
}  // namespace arbre_detail

// Vérifie un nœud importé et l'ajoute ; "" = gardé, sinon la raison.
inline std::string ArbreAjouterNoeud(Arbre& a, ArbreNoeud n, const std::string& par) {
    using namespace arbre_detail;
    if (!IdValide(n.id)) return "identifiant illisible";
    if (a.Noeud(n.id)) return "existe déjà";
    if (n.titre.empty() || n.titre.size() > 120) return "titre manquant ou trop long";
    if (n.savoir.empty() && n.regles.empty()) return "rien à apprendre (ni savoir ni règle)";
    if (n.savoir.size() > 30) n.savoir.resize(30);
    std::erase_if(n.savoir, [](const std::string& s) { return !TexteSur(s, 10, 500); });
    std::erase_if(n.regles, [&](const ArbreRegle& r) { return !ConditionValide(r.si) || !TexteSur(r.alors, 10, 400) || (!r.aller.empty() && r.aller != "fin"); });
    if (n.savoir.empty() && n.regles.empty()) return "tout son contenu a été refusé (liens, textes trop longs)";
    for (auto& m : n.mots) m = LowerFr(m);
    if (n.mots.size() > 20) n.mots.resize(20);
    std::erase_if(n.pour, [&](const std::string& p) { return !a.Noeud(p); });
    if (!n.parent.empty() && !a.Noeud(n.parent)) n.parent.clear();
    n.par = par;
    for (auto& r : n.regles) r.par = par;
    a.noeuds.push_back(std::move(n));
    return {};
}

// Applique la mémoire à l'arbre chargé des assets : compétences importées, greffes, savoirs appris, doutes.
inline void ArbreAppliquer(Arbre& a, nlohmann::json& m) {
    ArbreMemoireComplete(m);
    for (const auto& x : m["noeuds"]) ArbreAjouterNoeud(a, NoeudDeJson(x), x.value("par", std::string{"importé"}));
    GrefferArbre(a, m);
    for (const auto& s : m["savoirs"])
        if (ArbreNoeud* n = a.Noeud(s.value("noeud", std::string{}))) n->savoir.push_back("(appris) " + s.value("texte", std::string{}));
    for (const auto& d : m["doutes"]) {
        const std::string cle = d.value("cle", std::string{}), noeud = cle.substr(0, cle.find('#'));
        if (ArbreNoeud* n = a.Noeud(noeud))
            for (auto& r : n->regles)
                if (ArbreCle(noeud, r.si) == cle) r.doute = true;
    }
}

// La compétence d'un texte (mot du domaine le plus long trouvé) ; defaut si aucune.
inline std::string ArbreNoeudPour(const Arbre& a, const std::string& texte, const std::string& defaut) {
    const std::string l = " " + LowerFr(texte) + " ";
    std::string best = defaut;
    std::size_t bestLen = 0;
    for (const auto& n : a.noeuds)
        for (const auto& k : n.mots)
            if (k.size() > bestLen && l.find(k) != std::string::npos) best = n.id, bestLen = k.size();
    return best;
}

// OMNIS apprend une chose sur le tas ; renvoie true si elle est nouvelle et gardée.
inline bool ArbreApprendre(nlohmann::json& m, Arbre* a, const std::string& noeud, const std::string& texte, const std::string& source, long long now) {
    ArbreMemoireComplete(m);
    if (!arbre_detail::TexteSur(texte, 15, 400)) return false;
    if (a && !a->Noeud(noeud)) return false;
    const std::string l = LowerFr(texte);
    std::size_t memes = 0;
    for (const auto& s : m["savoirs"]) {
        if (LowerFr(s.value("texte", std::string{})) == l) return false;
        memes += s.value("noeud", std::string{}) == noeud;
    }
    if (memes >= kSavoirsParNoeud) {  // le plus ancien de cette compétence laisse la place
        auto& arr = m["savoirs"];
        for (auto it = arr.begin(); it != arr.end(); ++it)
            if (it->value("noeud", std::string{}) == noeud) {
                arr.erase(it);
                break;
            }
        if (a)
            if (ArbreNoeud* n = a->Noeud(noeud))
                if (auto it = std::ranges::find_if(n->savoir, [](const std::string& s) { return s.rfind("(appris) ", 0) == 0; }); it != n->savoir.end())
                    n->savoir.erase(it);
    }
    m["savoirs"].push_back({{"noeud", noeud}, {"texte", texte}, {"source", source}, {"le", now}});
    if (a) a->Noeud(noeud)->savoir.push_back("(appris) " + texte);
    return true;
}

// Résultat d'une vidéo (verdict à 12 h : bonne, moyenne, mauvaise) sur les règles qui l'ont décidée. Une fois par vidéo.
inline bool ArbreNoterVideo(nlohmann::json& m, const std::string& id, const nlohmann::json& etapes, const std::string& verdict) {
    ArbreMemoireComplete(m);
    if (id.empty() || !etapes.is_array() || (verdict != "bonne" && verdict != "moyenne" && verdict != "mauvaise")) return false;
    if (arbre_detail::Contient(m["comptees"], id)) return false;
    for (const auto& e : etapes) {
        auto& s = m["stats"][ArbreCle(e.value("noeud", std::string{}), e.value("si", std::string{}))];
        if (!s.is_object()) s = nlohmann::json::object();
        s["n"] = s.value("n", 0) + 1;
        s[verdict] = s.value(verdict, 0) + 1;
    }
    m["comptees"].push_back(id);
    if (m["comptees"].size() > 400) m["comptees"].erase(m["comptees"].begin());
    return true;
}

// OMNIS revoit son arbre d'après ses chiffres : met en doute ce qui rate, confirme ce qui marche. Renvoie ce qui a changé.
inline std::vector<std::string> ArbreAdapter(Arbre& a, nlohmann::json& m, long long now) {
    ArbreMemoireComplete(m);
    std::vector<std::string> dit;
    for (auto& n : a.noeuds)
        for (auto& r : n.regles) {
            const std::string cle = ArbreCle(n.id, r.si);
            if (!m["stats"].contains(cle)) continue;
            const auto& s = m["stats"][cle];
            const int tot = s.value("n", 0), bonnes = s.value("bonne", 0), ratees = s.value("mauvaise", 0);
            // Une vidéo ratée a beaucoup de causes : il faut 6 vidéos, 60 % ratées et presque aucune bonne.
            if (!r.doute && tot >= 6 && ratees * 10 >= tot * 6 && bonnes * 100 <= tot * 15) {
                r.doute = true;
                m["doutes"].push_back({{"cle", cle}, {"le", now}, {"raison", std::to_string(ratees) + " vidéos ratées sur " + std::to_string(tot)}});
                dit.push_back("je mets en doute ma règle « " + r.alors.substr(0, 90) + " » (" + n.titre + ") : " + std::to_string(ratees) + " vidéos ratées sur " +
                              std::to_string(tot));
            }
            if (!r.par.empty() && !r.doute && tot >= 5 && bonnes >= 2 && bonnes >= ratees && !arbre_detail::Contient(m["confirmees"], cle)) {
                m["confirmees"].push_back(cle);
                dit.push_back("la règle apprise « " + r.alors.substr(0, 90) + " » marche : " + std::to_string(bonnes) + " bonnes vidéos sur " + std::to_string(tot));
            }
        }
    return dit;
}

// Importe un arbre écrit ailleurs (par exemple par Gemini) : compétences nouvelles et greffes sur les décisions.
// Renvoie le nombre d'éléments gardés ; « refus » reçoit les raisons des refus.
inline int ArbreImporter(Arbre& a, nlohmann::json& m, const nlohmann::json& doc, const std::string& par, const std::string& fichier, long long now,
                         std::vector<std::string>& refus) {
    ArbreMemoireComplete(m);
    if (!doc.is_object()) return refus.push_back("pas un objet JSON"), 0;
    int gardes = 0;
    if (doc.contains("noeuds") && doc["noeuds"].is_array()) {
        if (doc["noeuds"].size() > 200) return refus.push_back("plus de 200 compétences : découpe le fichier"), 0;
        // les parents d'abord (un enfant peut citer un parent du même fichier)
        std::vector<nlohmann::json> reste(doc["noeuds"].begin(), doc["noeuds"].end());
        for (int tour = 0; tour < 8 && !reste.empty(); ++tour) {
            std::vector<nlohmann::json> plusTard;
            for (auto x : reste) {
                const std::string parent = x.is_object() ? x.value("parent", std::string{}) : std::string{};
                bool parentAVenir = false;
                for (const auto& y : reste)
                    if (y.is_object() && y.value("id", std::string{}) == parent && !a.Noeud(parent)) parentAVenir = true;
                if (parentAVenir && tour < 7) {
                    plusTard.push_back(x);
                    continue;
                }
                const std::string pb = ArbreAjouterNoeud(a, NoeudDeJson(x), par);
                if (pb.empty()) {
                    x["par"] = par;
                    m["noeuds"].push_back(x);
                    ++gardes;
                } else
                    refus.push_back((x.is_object() ? x.value("id", std::string{"?"}) : std::string{"?"}) + " : " + pb);
            }
            reste = std::move(plusTard);
        }
    }
    if (doc.contains("greffes") && doc["greffes"].is_array())
        for (const auto& g : doc["greffes"]) {
            const std::string noeud = g.value("noeud", std::string{});
            ArbreRegle r = RegleDeJson(g.value("regle", nlohmann::json::object()));
            r.par = par;
            if (const std::string pb = VerifierGreffe(a, noeud, r); !pb.empty()) {
                refus.push_back("greffe " + noeud + " : " + pb);
                continue;
            }
            m["greffes"].push_back({{"noeud", noeud}, {"regle", RegleJson(r)}, {"par", par}, {"le", now}});
            auto& rs = a.Noeud(noeud)->regles;
            rs.insert(rs.begin(), r);
            ++gardes;
        }
    m["importes"].push_back({{"fichier", fichier}, {"par", par}, {"gardes", gardes}, {"refus", static_cast<int>(refus.size())}, {"le", now}});
    return gardes;
}

// OMNIS comble seul un trou, par analogie : il reprend la décision de la règle du nœud qui ressemble le plus à la
// situation (celle qui parle des mêmes faits), sous une condition qui décrit exactement cette situation. La règle part
// « à l'essai » : ses vidéos la confirment ou la mettent en doute (ArbreAdapter). Renvoie "" si comblé, sinon la raison.
inline std::string ArbreCombler(Arbre& a, nlohmann::json& m, const ArbreTrou& t, long long now) {
    ArbreMemoireComplete(m);
    ArbreNoeud* n = a.Noeud(t.noeud);
    if (!n) return "nœud inconnu";
    std::string si;
    for (const auto& [k, v] : t.faits) {
        double x = 0;
        if (v == "(inconnu)") si += (si.empty() ? "" : " et ") + std::string("pas ") + k;
        else if (!arbre_detail::Number(v, x) && v.find(' ') == std::string::npos && v.size() <= 30) si += (si.empty() ? "" : " et ") + k + " = " + v;
    }
    if (si.empty()) return "situation trop chiffrée pour une règle par analogie";
    const ArbreRegle* proche = nullptr;
    int meilleur = -1;
    for (const auto& r : n->regles) {
        if (r.doute || r.alors.empty()) continue;
        int score = 0;
        for (const auto& [k, v] : t.faits) score += r.si.find(k) != std::string::npos;
        if (!r.si.empty()) score += 1;  // une règle précise vaut mieux que la règle « par défaut » qui a raté
        if (score > meilleur) meilleur = score, proche = &r;
    }
    if (!proche) return "aucune règle à imiter dans ce nœud";
    ArbreRegle r;
    r.si = si;
    r.alors = "(à l'essai, par analogie) " + proche->alors;
    if (r.alors.size() > 400) r.alors.resize(400);
    r.pose = proche->pose;
    r.aller = proche->aller;
    r.par = "omnis";
    if (const std::string pb = VerifierGreffe(a, t.noeud, r); !pb.empty()) return pb;
    m["greffes"].push_back({{"noeud", t.noeud}, {"regle", RegleJson(r)}, {"par", "omnis"}, {"le", now}});
    n->regles.insert(n->regles.begin(), r);
    return {};
}

// Le savoir utile pour un parcours : celui des nœuds visités et des compétences qui servent à ces nœuds ;
// ce qui a été appris sur le tas passe en premier (c'est ce qui est propre à SA chaîne). Le reste est pris à tour de rôle,
// une ligne par compétence (la première est la plus importante) : avant, les premières compétences remplissaient tout le
// budget et les suivantes n'étaient jamais lues. Une ligne trop longue pour la place qui reste est sautée, pas la fin.
inline std::string ArbreSavoirDuParcours(const Arbre& a, const ArbreParcours& p, const std::vector<std::string>& noeuds, std::size_t maxChars) {
    std::vector<std::string> appris;
    std::vector<std::vector<std::string>> parNoeud;
    std::set<std::string> vus, pris;
    const auto prendre = [&](const ArbreNoeud& n) {
        if (!pris.insert(n.id).second) return;
        std::vector<std::string> mien;
        for (const auto& s : n.savoir)
            if (vus.insert(s).second) (s.rfind("(appris) ", 0) == 0 ? appris : mien).push_back("- [" + n.titre + "] " + s);
        if (!mien.empty()) parNoeud.push_back(std::move(mien));
    };
    for (const auto& e : p.etapes) {
        if (!noeuds.empty() && std::ranges::find(noeuds, e.noeud) == noeuds.end()) continue;
        if (const ArbreNoeud* n = a.Noeud(e.noeud)) prendre(*n);
        for (const auto& n : a.noeuds)
            if (std::ranges::find(n.pour, e.noeud) != n.pour.end()) prendre(n);
    }
    std::vector<std::string> ordre(appris.rbegin(), appris.rend());  // le plus récent d'abord
    for (std::size_t rang = 0;; ++rang) {
        bool reste = false;
        for (const auto& v : parNoeud)
            if (rang < v.size()) ordre.push_back(v[rang]), reste = true;
        if (!reste) break;
    }
    std::string out;
    for (const auto& s : ordre)
        if (out.size() + s.size() + 1 <= maxChars) out += s + "\n";
    return out;
}

// Le savoir d'une compétence trouvée par ses mots (pour une question en dehors d'une vidéo).
inline std::string ArbreSavoirPour(const Arbre& a, const std::string& texte, std::size_t maxChars) {
    const std::string id = ArbreNoeudPour(a, texte, {});
    const ArbreNoeud* n = id.empty() ? nullptr : a.Noeud(id);
    if (!n) return {};
    std::string out = n->titre + " :\n";
    for (auto it = n->savoir.rbegin(); it != n->savoir.rend(); ++it) {
        if (out.size() + it->size() + 3 > maxChars) break;
        out += "- " + *it + "\n";
    }
    return out;
}

// Niveaux du skill tree (0 à 5) : l'expérience vient des vidéos décidées, de ce qui a été appris et confirmé.
inline nlohmann::json ArbreEtat(const Arbre& a, const nlohmann::json& m) {
    nlohmann::json noeuds = nlohmann::json::array();
    double somme = 0;
    int appris = 0;
    for (const auto& n : a.noeuds) {
        int usages = 0, doutes = 0, savoirsAppris = 0;
        for (const auto& r : n.regles) {
            const std::string cle = ArbreCle(n.id, r.si);
            if (m.contains("stats") && m["stats"].contains(cle)) usages += m["stats"][cle].value("n", 0);
            doutes += r.doute;
        }
        for (const auto& s : n.savoir) savoirsAppris += s.rfind("(appris) ", 0) == 0;
        int servi = 0;  // une compétence de savoir monte un peu avec les vidéos des décisions qu'elle sert, surtout avec ce qu'elle apprend
        for (const auto& p : n.pour)
            if (const ArbreNoeud* d = a.Noeud(p))
                for (const auto& r : d->regles)
                    if (m.contains("stats") && m["stats"].contains(ArbreCle(d->id, r.si))) servi += m["stats"][ArbreCle(d->id, r.si)].value("n", 0);
        const double xp = usages + servi / 4.0 + 3.0 * savoirsAppris;
        const int niveau = std::min(5, static_cast<int>(std::floor(std::log2(1 + xp) / 1.3)));
        somme += niveau;
        appris += savoirsAppris;
        noeuds.push_back({{"id", n.id}, {"titre", n.titre}, {"parent", n.parent}, {"branche", n.branche}, {"niveau", niveau}, {"usages", usages},
                          {"appris", savoirsAppris}, {"savoir", n.savoir.size()}, {"regles", n.regles.size()}, {"doutes", doutes}, {"par", n.par}});
    }
    return {{"schema", kArbreSchema}, {"competences", a.noeuds.size()}, {"appris", appris},
            {"niveau_moyen", a.noeuds.empty() ? 0.0 : std::round(somme / a.noeuds.size() * 10) / 10}, {"noeuds", noeuds}};
}

}  // namespace companion
