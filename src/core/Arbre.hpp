#pragma once
// Arbre : l'arborescence vidéo d'OMNIS (assets/arbre/video.json), parcourue sans aucun appel à Claude ni à Gemini.
//
// Chaque nœud pose une question (sujet, format, accroche, son, visuels, style, montage, publication, bilan) ; ses
// règles sont lues dans l'ordre et la première dont la condition est vraie décide. Une règle peut noter un fait
// (« pose ») que les nœuds suivants lisent : les décisions s'enchaînent comme dans un vrai planning.
// Un nœud où aucune règle ne marche est un TROU : OMNIS le dépose dans le pont (arbre/trous/<id>.json) avec les faits
// du moment ; Claude, côté Omnis Diffusion, propose une règle (arbre/greffes/<id>.json) ; OMNIS la vérifie (nœud connu,
// condition lisible, saut valide, texte court) et la garde dans arbre_appris.json, AVANT les règles d'origine du nœud.
// L'arbre grandit donc à chaque vidéo, et chaque greffe peut être relue ou effacée (c'est un simple fichier JSON).

#include <algorithm>
#include <cstdint>
#include <filesystem>
#include <fstream>
#include <map>
#include <set>
#include <sstream>
#include <string>
#include <vector>

#include <nlohmann/json.hpp>

namespace companion {

inline constexpr const char* kArbreSchema = "omnis-arbre/1";

struct ArbreRegle {
    std::string si, alors, aller;             // condition, décision, nœud suivant (vide = le « suivant » du nœud)
    std::map<std::string, std::string> pose;  // faits notés quand la règle décide
    std::string par;                          // "" = d'origine, "claude" = greffe apprise, "gemini" = importée
    bool doute = false;                       // mise en doute par OMNIS (trop de vidéos ratées) : ignorée au parcours
};

struct ArbreNoeud {
    std::string id, branche, titre, but, suivant;
    std::string parent;                // place dans le skill tree (vide = une racine de branche)
    std::string par;                   // "" = d'origine, sinon qui l'a ajouté (« gemini », « claude »…)
    std::vector<std::string> voir;
    std::vector<std::string> mots;     // mots du domaine (minuscules) : trouver la compétence d'une question
    std::vector<std::string> pour;     // nœuds de décision où ce savoir sert (« accroche », « montage »…)
    std::vector<std::string> savoir;   // ce qu'un pro sait : d'origine, puis appris sur le tas (« (appris) … »)
    std::vector<ArbreRegle> regles;
};

struct Arbre {
    std::string racine;
    std::vector<ArbreNoeud> noeuds;
    [[nodiscard]] const ArbreNoeud* Noeud(const std::string& id) const {
        for (const auto& n : noeuds)
            if (n.id == id) return &n;
        return nullptr;
    }
    [[nodiscard]] ArbreNoeud* Noeud(const std::string& id) {
        for (auto& n : noeuds)
            if (n.id == id) return &n;
        return nullptr;
    }
    [[nodiscard]] bool Empty() const { return noeuds.empty(); }
};

using ArbreFaits = std::map<std::string, std::string>;

namespace arbre_detail {
inline std::string Trim(std::string s) {
    const auto b = s.find_first_not_of(" \t"), e = s.find_last_not_of(" \t");
    return b == std::string::npos ? std::string{} : s.substr(b, e - b + 1);
}
inline bool Number(const std::string& s, double& v) {
    if (s.empty()) return false;
    try {
        size_t used = 0;
        v = std::stod(s, &used);
        return used == s.size();
    } catch (...) {
        return false;
    }
}
inline bool CleValide(const std::string& k) {
    if (k.empty() || k.size() > 40) return false;
    return std::all_of(k.begin(), k.end(), [](char c) { return (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '_'; });
}
inline std::vector<std::string> Clauses(const std::string& si) {
    std::vector<std::string> out;
    std::string s = " " + si + " ";
    size_t p = 0;
    for (size_t q; (q = s.find(" et ", p)) != std::string::npos; p = q + 3) out.push_back(Trim(s.substr(p, q - p)));
    out.push_back(Trim(s.substr(p)));
    out.erase(std::remove(out.begin(), out.end(), std::string{}), out.end());
    return out;
}
struct Clause {
    std::string cle, op, val;  // op vide = « existe », "!" = « pas »
};
// Lit une clause ; false = illisible.
inline bool Lire(const std::string& c, Clause& out) {
    static const char* ops[] = {"<=", ">=", "!=", "=", "<", ">"};
    for (const char* op : ops) {
        const auto p = c.find(op);
        if (p == std::string::npos) continue;
        out = {Trim(c.substr(0, p)), op, Trim(c.substr(p + std::string(op).size()))};
        return CleValide(out.cle) && !out.val.empty();
    }
    if (c.rfind("pas ", 0) == 0) {
        out = {Trim(c.substr(4)), "!", {}};
        return CleValide(out.cle);
    }
    out = {c, {}, {}};
    return CleValide(out.cle);
}
inline bool Vrai(const std::string& v) { return !v.empty() && v != "non" && v != "0" && v != "false"; }
}  // namespace arbre_detail

// Condition lisible ? (vide = toujours vraie)
inline bool ConditionValide(const std::string& si) {
    arbre_detail::Clause c;
    for (const auto& s : arbre_detail::Clauses(si))
        if (!arbre_detail::Lire(s, c)) return false;
    return si.size() <= 200;
}

// Vrai si toutes les clauses le sont ; « lus » reçoit les faits consultés (pour décrire un trou).
inline bool Evaluer(const std::string& si, const ArbreFaits& f, std::set<std::string>* lus = nullptr) {
    using namespace arbre_detail;
    for (const auto& s : Clauses(si)) {
        Clause c;
        if (!Lire(s, c)) return false;
        if (lus) lus->insert(c.cle);
        const auto it = f.find(c.cle);
        const std::string v = it == f.end() ? std::string{} : it->second;
        if (c.op.empty()) {
            if (!Vrai(v)) return false;
            continue;
        }
        if (c.op == "!") {
            if (Vrai(v)) return false;
            continue;
        }
        if (it == f.end()) return false;  // fait inconnu : la clause ne peut pas être vraie
        double a = 0, b = 0;
        const bool num = Number(v, a) && Number(c.val, b);
        bool ok;
        if (c.op == "=") ok = num ? a == b : v == c.val;
        else if (c.op == "!=") ok = num ? a != b : v != c.val;
        else if (!num) ok = false;
        else if (c.op == "<") ok = a < b;
        else if (c.op == "<=") ok = a <= b;
        else if (c.op == ">") ok = a > b;
        else ok = a >= b;
        if (!ok) return false;
    }
    return true;
}

inline ArbreRegle RegleDeJson(const nlohmann::json& r) {
    ArbreRegle x;
    x.si = r.value("si", std::string{});
    x.alors = r.value("alors", std::string{});
    x.aller = r.value("aller", std::string{});
    x.par = r.value("par", std::string{});
    if (r.contains("pose") && r["pose"].is_object()) {
        for (const auto& [k, v] : r["pose"].items()) {
            if (v.is_string()) x.pose[k] = v.get<std::string>();
            else if (v.is_number()) x.pose[k] = v.dump();
        }
    }
    return x;
}

inline nlohmann::json RegleJson(const ArbreRegle& r) {
    nlohmann::json j{{"si", r.si}, {"alors", r.alors}};
    if (r.doute) j["doute"] = true;
    if (!r.aller.empty()) j["aller"] = r.aller;
    if (!r.pose.empty()) j["pose"] = r.pose;
    if (!r.par.empty()) j["par"] = r.par;
    return j;
}

inline std::vector<std::string> Chaines(const nlohmann::json& x, const char* k) {
    std::vector<std::string> v;
    if (x.contains(k) && x[k].is_array())
        for (const auto& s : x[k])
            if (s.is_string()) v.push_back(s.get<std::string>());
    return v;
}

inline ArbreNoeud NoeudDeJson(const nlohmann::json& x) {
    ArbreNoeud n;
    if (!x.is_object()) return n;
    n.id = x.value("id", std::string{});
    n.branche = x.value("branche", std::string{});
    n.titre = x.value("titre", std::string{});
    n.but = x.value("but", std::string{});
    n.suivant = x.value("suivant", std::string{});
    n.parent = x.value("parent", std::string{});
    n.par = x.value("par", std::string{});
    n.voir = Chaines(x, "voir");
    n.mots = Chaines(x, "mots");
    n.pour = Chaines(x, "pour");
    n.savoir = Chaines(x, "savoir");
    if (x.contains("regles") && x["regles"].is_array())
        for (const auto& r : x["regles"]) n.regles.push_back(RegleDeJson(r));
    return n;
}

inline Arbre LoadArbre(const std::filesystem::path& file) {
    Arbre a;
    std::ifstream in(file, std::ios::binary);
    if (!in) return a;
    try {
        const auto j = nlohmann::json::parse(in);
        a.racine = j.value("racine", std::string{});
        for (const auto& x : j.at("noeuds"))
            if (ArbreNoeud n = NoeudDeJson(x); !n.id.empty()) a.noeuds.push_back(std::move(n));
    } catch (...) {
        return {};
    }
    if (!a.Noeud(a.racine)) return {};
    return a;
}

// Une greffe (règle proposée) est-elle sûre pour cet arbre ? "" = oui, sinon la raison.
inline std::string VerifierGreffe(const Arbre& a, const std::string& noeud, const ArbreRegle& r) {
    if (!a.Noeud(noeud)) return "nœud inconnu";
    if (r.si.empty()) return "une greffe doit avoir une condition (sinon elle masque tout le nœud)";
    if (!ConditionValide(r.si)) return "condition illisible";
    if (r.alors.size() < 10 || r.alors.size() > 400) return "décision trop courte ou trop longue";
    if (r.alors.find("http") != std::string::npos) return "pas de lien dans une décision";
    if (!r.aller.empty() && r.aller != "fin" && !a.Noeud(r.aller)) return "saut vers un nœud inconnu";
    if (r.aller == noeud) return "saut vers le même nœud (boucle)";
    if (r.pose.size() > 4) return "trop de faits posés";
    for (const auto& [k, v] : r.pose)
        if (!arbre_detail::CleValide(k) || v.empty() || v.size() > 40) return "fait posé illisible";
    for (const auto& x : a.Noeud(noeud)->regles)
        if (x.si == r.si) return "le nœud a déjà une règle avec cette condition";
    return {};
}

// Ajoute les greffes (avant les règles d'origine du nœud, la plus récente d'abord) ; renvoie le nombre gardé.
inline int GrefferArbre(Arbre& a, const nlohmann::json& appris) {
    int n = 0;
    if (!appris.is_object() || !appris.contains("greffes") || !appris["greffes"].is_array()) return 0;
    for (const auto& g : appris["greffes"]) {
        if (!g.is_object()) continue;
        const std::string noeud = g.value("noeud", std::string{});
        ArbreRegle r = RegleDeJson(g.value("regle", nlohmann::json::object()));
        r.par = g.value("par", r.par.empty() ? std::string{"claude"} : r.par);
        if (!VerifierGreffe(a, noeud, r).empty()) continue;
        auto& rs = a.Noeud(noeud)->regles;
        rs.insert(rs.begin(), std::move(r));
        ++n;
    }
    return n;
}

struct ArbreEtape {
    std::string noeud, titre, decision, par, si;
};
struct ArbreTrou {
    std::string noeud, but;
    ArbreFaits faits;               // les faits que le nœud a lus, tels qu'ils étaient
    std::vector<ArbreRegle> regles;  // les règles qui existaient (pour que Claude complète sans répéter)
};
struct ArbreParcours {
    std::vector<ArbreEtape> etapes;
    std::vector<ArbreTrou> trous;
    ArbreFaits faits;  // faits à la fin (décisions comprises)
    bool fin = false;  // arrivé au bout (« fin ») sans boucle
};

inline ArbreParcours Parcourir(const Arbre& a, ArbreFaits faits) {
    ArbreParcours p;
    std::string id = a.racine;
    std::set<std::string> vus;
    while (!id.empty() && id != "fin") {
        const ArbreNoeud* n = a.Noeud(id);
        if (!n || !vus.insert(id).second) break;  // nœud inconnu ou boucle : on s'arrête net
        std::set<std::string> lus;
        const ArbreRegle* choisie = nullptr;
        for (const auto& r : n->regles)
            if (!r.doute && Evaluer(r.si, faits, &lus)) {
                choisie = &r;
                break;
            }
        if (!choisie) {
            ArbreTrou t{n->id, n->but, {}, n->regles};
            for (const auto& k : lus) {
                const auto it = faits.find(k);
                t.faits[k] = it == faits.end() ? std::string("(inconnu)") : it->second;
            }
            p.trous.push_back(std::move(t));
            id = n->suivant;
            continue;
        }
        for (const auto& [k, v] : choisie->pose) faits[k] = v;
        p.etapes.push_back({n->id, n->titre, choisie->alors, choisie->par, choisie->si});
        id = choisie->aller.empty() ? n->suivant : choisie->aller;
    }
    p.fin = id == "fin";
    p.faits = std::move(faits);
    return p;
}

// Identifiant stable d'un trou : même nœud + mêmes faits = même trou (on ne redemande pas deux fois).
inline std::string TrouId(const ArbreTrou& t) {
    std::uint32_t h = 2166136261u;
    std::string s = t.noeud;
    for (const auto& [k, v] : t.faits) s += "|" + k + "=" + v;
    for (unsigned char c : s) h = (h ^ c) * 16777619u;
    std::ostringstream o;
    o << t.noeud << "-" << std::hex << h;
    return o.str();
}

inline nlohmann::json TrouJson(const ArbreTrou& t, long long cree) {
    nlohmann::json regles = nlohmann::json::array();
    for (const auto& r : t.regles) regles.push_back(RegleJson(r));
    return {{"schema", kArbreSchema}, {"id", TrouId(t)}, {"noeud", t.noeud}, {"but", t.but}, {"faits", t.faits}, {"regles", regles}, {"cree", cree}};
}

inline nlohmann::json ParcoursJson(const ArbreParcours& p) {
    nlohmann::json e = nlohmann::json::array();
    for (const auto& s : p.etapes) {
        nlohmann::json x{{"noeud", s.noeud}, {"si", s.si}, {"decision", s.decision}};
        if (!s.par.empty()) x["par"] = s.par;
        e.push_back(std::move(x));
    }
    nlohmann::json t = nlohmann::json::array();
    for (const auto& x : p.trous) t.push_back(x.noeud);
    return {{"etapes", e}, {"trous", t}};
}

// Résumé à donner au petit modèle local (ou à lire à voix haute) : une ligne par décision.
inline std::string ParcoursTexte(const ArbreParcours& p) {
    std::string s;
    for (const auto& e : p.etapes) s += "- " + e.titre + " " + e.decision + "\n";
    for (const auto& t : p.trous) s += "- (" + t.noeud + " : pas encore de règle, question posée à Claude)\n";
    return s;
}

}  // namespace companion
