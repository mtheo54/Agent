#pragma once
// Juge : OMNIS juge lui-même ses vidéos, sans demander à personne.
//
// Chaque critère (accroche courte, type d'accroche, relance, durée, fin, rythme du montage, nouveauté, tendance…) est
// mesuré sur la vidéo, sans modèle de langage, et rattaché à une compétence de son skill tree. Le juge combine les
// critères avec des poids (régression logistique) et donne : une probabilité que la vidéo soit « bonne », une note sur
// 10, un verdict, son raisonnement (ce qui pèse pour et contre) et les corrections à faire.
//
// Les poids partent de ce qu'un pro sait (le skill tree) et évoluent :
//   - avec SES chiffres : à chaque bilan à 12 h, il compare sa prédiction au vrai verdict et corrige ses poids ;
//   - avec les comptes des AUTRES : les vidéos vues par la veille (les meilleures et les autres) l'entraînent aussi,
//     avec moins de poids (ce n'est pas sa chaîne) ; leur rythme et leur durée déplacent ses repères ;
//   - avec ce qui se passe sur TikTok : sujets chauds, durée et rythme des vidéos qui marchent en ce moment.
// Il suit sa propre justesse (prédictions confirmées ou non) et dit quand il se trompe souvent. Quand un critère
// compte beaucoup plus (ou moins) que prévu sur SA chaîne, il le dit : c'est une leçon pour le skill tree.

#include "core/TextFr.hpp"

#include <algorithm>
#include <cctype>
#include <cmath>
#include <map>
#include <set>
#include <string>
#include <vector>

#include <nlohmann/json.hpp>

namespace companion {

inline constexpr const char* kJugeSchema = "omnis-juge/1";

struct JugeCritere {
    const char* id;
    const char* noeud;    // compétence du skill tree
    const char* titre;
    double prior;         // poids de départ (ce qu'un pro sait)
    const char* conseil;  // correction quand le critère est faible ("" = rien à corriger dans le script)
};

inline const std::vector<JugeCritere>& JugeCriteres() {
    static const std::vector<JugeCritere> c = {
        {"accroche_courte", "accroche_art", "accroche courte", 0.45, "Raccourcis l'accroche à 12 mots au plus."},
        {"accroche_type", "accroche_art", "accroche qui a un angle", 0.40, "Donne un angle clair à l'accroche : un chiffre, une erreur, le résultat d'abord, une question, un secret ou un défi."},
        {"accroche_ecran", "accroche_art", "accroche écrite à l'écran", 0.30, "Écris l'accroche à l'écran dès la première ligne."},
        {"sans_politesse", "accroche_art", "pas de « salut »", 0.25, "Supprime « salut », « bonjour » ou « aujourd'hui on va » du début : entre direct dans le sujet."},
        {"relance", "relance_fin", "relance vers 6-8 s", 0.25, "Ajoute une relance vers 6-8 s : un chiffre, « et le pire… », une question."},
        {"duree_cible", "formats_courts", "bonne durée", 0.40, "Rapproche la durée de la cible du format."},
        {"debit", "voix_son", "débit de voix", 0.20, "Vise 2,2 à 3,3 mots par seconde : coupe des mots si c'est trop dense, resserre si c'est trop lent."},
        {"ecran_court", "sous_titres", "textes d'écran courts", 0.20, "6 mots au plus par texte à l'écran."},
        {"fin", "relance_fin", "fin qui relance", 0.25, "Finis sur une question précise, ou une dernière phrase qui ramène à la première (boucle)."},
        {"concret", "ecriture", "concret (chiffres, exemples)", 0.25, "Ajoute un chiffre ou un exemple concret : « 3 dB », « en 10 secondes »."},
        {"sans_remplissage", "ecriture", "pas de remplissage", 0.20, "Enlève les mots de remplissage (en fait, du coup, vraiment, voilà…)."},
        {"nouveaute", "idee", "sujet neuf sur la chaîne", 0.25, "Ce sujet ressemble trop à une vidéo récente : change d'angle ou de sujet."},
        {"tendance", "idee", "dans la tendance", 0.15, ""},
        {"rythme_montage", "art_montage", "rythme du montage", 0.30, "Change de plan plus souvent (ou moins) pour te rapprocher du rythme des vidéos qui marchent."},
        {"format_chaine", "strategie", "format qui marche sur la chaîne", 0.20, ""},
    };
    return c;
}

struct JugeLigne {
    std::string voix, ecran;
    double t0 = 0, t1 = 0;
};

struct JugeVideo {
    std::string id, format, sujet, titre, accroche;
    std::vector<JugeLigne> lignes;
    double duree = 0, cible = 0;  // secondes
    double planMoyen = -1;        // montage : durée moyenne d'un plan (s), -1 = pas encore monté
    double motsSousTitre = -1;    // montage : mots par sous-titre
};

// Ce que le juge sait du monde : sa chaîne et TikTok.
struct JugeContexte {
    std::vector<std::string> recents;        // sujets / titres de ses vidéos récentes
    std::vector<std::string> sujetsChauds;   // veille : sujets qui montent
    std::map<std::string, double> formats;   // score moyen (0..1) de chaque format sur SA chaîne
    double planCible = 2.4;                  // rythme visé (s par plan) : bougé par les meilleures vidéos vues
};

struct JugeAvis {
    double p = 0.5, note = 5;
    std::string verdict;                      // bonne, moyenne, mauvaise
    std::map<std::string, double> valeurs;    // critère -> mesure (0..1), seulement les critères mesurables
    std::vector<std::pair<std::string, double>> poids;  // critère -> contribution (signée), triée par importance
    std::vector<std::string> corrections;     // à faire, du plus important au moins important
    std::string raisonnement;
    nlohmann::json reglages = nlohmann::json::object();  // montage : réglages à changer (bornés par Omnis Diffusion)
};

namespace juge_detail {
inline std::vector<std::string> Mots(const std::string& s) {
    std::vector<std::string> out;
    std::string cur;
    for (const char ch : LowerFr(s)) {
        const unsigned char u = static_cast<unsigned char>(ch);
        if (std::isalnum(u) || u >= 0x80 || ch == '\'') cur += ch;
        else if (!cur.empty()) out.push_back(cur), cur.clear();
    }
    if (!cur.empty()) out.push_back(cur);
    return out;
}
inline bool Contient(const std::string& lower, std::initializer_list<const char*> xs) {
    for (const char* x : xs)
        if (lower.find(x) != std::string::npos) return true;
    return false;
}
inline bool Chiffre(const std::string& s) {
    return std::any_of(s.begin(), s.end(), [](char c) { return c >= '0' && c <= '9'; }) ||
           Contient(LowerFr(s), {" deux ", " trois ", " quatre ", " cinq ", " dix ", " cent ", " mille ", " moitié", " double"});
}
inline double Proche(double x, double cible, double tolerance) {  // 1 à la cible, ~0,37 à une tolérance
    return tolerance <= 0 ? 0 : std::exp(-std::pow((x - cible) / tolerance, 2));
}
inline double Jaccard(const std::string& a, const std::string& b) {
    std::set<std::string> A, B;
    for (auto& w : Mots(a))
        if (w.size() > 3) A.insert(w);
    for (auto& w : Mots(b))
        if (w.size() > 3) B.insert(w);
    if (A.empty() || B.empty()) return 0;
    int inter = 0;
    for (const auto& w : A) inter += B.contains(w);
    return static_cast<double>(inter) / static_cast<double>(A.size() + B.size() - inter);
}
inline double Sigmoide(double z) { return 1 / (1 + std::exp(-z)); }
}  // namespace juge_detail

// Les critères mesurables sur une accroche seule (sert aussi pour les vidéos des autres, vues par la veille).
inline void JugeMesurerAccroche(const std::string& accroche, std::map<std::string, double>& v) {
    using namespace juge_detail;
    if (accroche.empty()) return;
    const std::string l = " " + LowerFr(accroche) + " ";
    const auto n = Mots(accroche).size();
    v["accroche_courte"] = n <= 12 ? 1.0 : std::max(0.0, 1 - (static_cast<double>(n) - 12) / 8);
    const bool angle = Chiffre(accroche) || l.find('?') != std::string::npos ||
                       Contient(l, {"arrête", "erreur", "personne ne", "secret", "le pire", "jamais", "mythe", "vrai ou", "défi", "jour ", "pov", "tu fais",
                                    "tu perds", "si tu", "voilà", "résultat", "avant", "pourquoi", "comment", "stop"});
    v["accroche_type"] = angle ? 1.0 : 0.0;
    v["sans_politesse"] = Contient(l, {" salut", " bonjour", " hello", " coucou", "aujourd'hui on", "aujourd’hui on", "dans cette vidéo", "bienvenue"}) ? 0.0 : 1.0;
}

// Mesure tous les critères possibles (ceux qu'on ne peut pas mesurer restent absents : ils ne pèsent pas).
inline std::map<std::string, double> JugeMesurer(const JugeVideo& vd, const JugeContexte& cx) {
    using namespace juge_detail;
    std::map<std::string, double> v;
    JugeMesurerAccroche(vd.accroche.empty() && !vd.lignes.empty() ? vd.lignes[0].voix : vd.accroche, v);
    if (!vd.lignes.empty()) {
        const std::string e0 = LowerFr(vd.lignes[0].ecran);
        v["accroche_ecran"] = e0.empty() ? 0.0 : Jaccard(vd.lignes[0].ecran, vd.lignes[0].voix) > 0.2 || Mots(e0).size() >= 2 ? 1.0 : 0.5;
        double mots = 0, ecranOk = 0, ecranN = 0, concret = 0, rempl = 0;
        bool relance = vd.duree < 12;  // une vidéo courte n'a pas besoin de relance
        for (const auto& l : vd.lignes) {
            const auto w = Mots(l.voix);
            mots += static_cast<double>(w.size());
            if (!l.ecran.empty()) ecranN += 1, ecranOk += Mots(l.ecran).size() <= 6 ? 1 : 0;
            concret += Chiffre(l.voix) ? 1 : 0;
            const std::string lv = " " + LowerFr(l.voix) + " ";
            for (const char* f : {" en fait ", " du coup ", " vraiment ", " voilà ", " genre ", " bref ", " en gros ", " littéralement "})
                for (std::size_t p = lv.find(f); p != std::string::npos; p = lv.find(f, p + 1)) rempl += 1;
            if (!relance && l.t0 >= 4.5 && l.t0 <= 10 &&
                (Chiffre(l.voix) || lv.find('?') != std::string::npos || Contient(lv, {" mais ", "le pire", " sauf ", " attends", " et là", "en vrai", "par contre"})))
                relance = true;
        }
        v["relance"] = relance ? 1.0 : 0.0;
        if (ecranN > 0) v["ecran_court"] = ecranOk / ecranN;
        v["concret"] = std::min(1.0, concret / std::max(1.0, static_cast<double>(vd.lignes.size()) / 3));
        v["sans_remplissage"] = std::max(0.0, 1 - rempl / std::max(1.0, mots / 25));
        if (vd.duree > 0) v["debit"] = Proche(mots / vd.duree, 2.75, 0.9);
        const std::string fin = " " + LowerFr(vd.lignes.back().voix) + " ";
        v["fin"] = fin.find('?') != std::string::npos || (vd.lignes.size() > 1 && Jaccard(vd.lignes.back().voix, vd.lignes[0].voix) >= 0.2) ||
                           Contient(fin, {"enregistre", "partie 2", "la suite", "abonne", "dis-moi", "dis moi", "en commentaire"})
                       ? 1.0
                       : 0.0;
    }
    if (vd.duree > 0 && vd.cible > 0) v["duree_cible"] = Proche(vd.duree, vd.cible, std::max(5.0, vd.cible * 0.35));
    if (!cx.recents.empty()) {
        double maxSim = 0;
        for (const auto& r : cx.recents) maxSim = std::max(maxSim, Jaccard(vd.sujet + " " + vd.titre, r));
        v["nouveaute"] = std::clamp(1 - (maxSim - 0.15) / 0.45, 0.0, 1.0);
    }
    if (!cx.sujetsChauds.empty()) {
        const std::string s = " " + LowerFr(vd.sujet + " " + vd.titre) + " ";
        bool chaud = false;
        for (const auto& c : cx.sujetsChauds) {
            std::string k = LowerFr(c);
            if (!k.empty() && k[0] == '#') k.erase(0, 1);
            if (k.size() >= 3 && s.find(k) != std::string::npos) chaud = true;
        }
        v["tendance"] = chaud ? 1.0 : 0.0;
    }
    if (vd.planMoyen > 0) v["rythme_montage"] = Proche(vd.planMoyen, cx.planCible, 0.9);
    if (auto it = cx.formats.find(vd.format); it != cx.formats.end()) v["format_chaine"] = std::clamp(it->second, 0.0, 1.0);
    return v;
}

// --- mémoire du juge (juge.json, dans les données d'OMNIS) ---
inline nlohmann::json JugeMemoireVide() {
    nlohmann::json w = nlohmann::json::object();
    for (const auto& c : JugeCriteres()) w[c.id] = c.prior;
    return {{"schema", kJugeSchema}, {"poids", w}, {"biais", 0.0}, {"predictions", nlohmann::json::object()}, {"justesse", nlohmann::json::array()},
            {"appris_soi", 0}, {"appris_autres", 0}, {"vus_autres", nlohmann::json::array()}, {"signales", nlohmann::json::object()}, {"plan_cible", 2.4}};
}
inline void JugeMemoireComplete(nlohmann::json& m) {
    if (!m.is_object() || m.value("schema", std::string{}) != kJugeSchema) m = JugeMemoireVide();
    const auto vide = JugeMemoireVide();
    for (const auto& [k, x] : vide.items())
        if (!m.contains(k) || m[k].type() != x.type()) m[k] = x;
    for (const auto& c : JugeCriteres())
        if (!m["poids"].contains(c.id) || !m["poids"][c.id].is_number()) m["poids"][c.id] = c.prior;
}

inline double JugeProbabilite(const nlohmann::json& m, const std::map<std::string, double>& v) {
    double z = m.value("biais", 0.0);
    for (const auto& [k, x] : v) z += m["poids"].value(k, 0.0) * (2 * x - 1);
    return juge_detail::Sigmoide(z);
}

inline JugeAvis Juger(const JugeVideo& vd, const JugeContexte& cx, nlohmann::json& m) {
    JugeMemoireComplete(m);
    JugeAvis a;
    a.valeurs = JugeMesurer(vd, cx);
    a.p = JugeProbabilite(m, a.valeurs);
    a.note = std::round(a.p * 100) / 10;
    a.verdict = a.p >= 0.62 ? "bonne" : a.p < 0.38 ? "mauvaise" : "moyenne";
    std::map<std::string, const JugeCritere*> par;
    for (const auto& c : JugeCriteres()) par[c.id] = &c;
    for (const auto& [k, x] : a.valeurs) a.poids.push_back({k, m["poids"].value(k, 0.0) * (2 * x - 1)});
    std::ranges::sort(a.poids, [](const auto& x, const auto& y) { return std::abs(x.second) > std::abs(y.second); });
    // Corrections : les critères faibles qui coûtent le plus, dans l'ordre de ce qu'ils coûtent.
    std::vector<std::pair<double, std::string>> faibles;
    for (const auto& [k, x] : a.valeurs)
        if (x < 0.6 && par.contains(k) && *par[k]->conseil) faibles.push_back({m["poids"].value(k, 0.0) * (1 - x), par[k]->conseil});
    std::ranges::sort(faibles, [](const auto& x, const auto& y) { return x.first > y.first; });
    for (const auto& f : faibles)
        if (f.first > 0.02) a.corrections.push_back(f.second);
    if (a.valeurs.contains("rythme_montage") && a.valeurs["rythme_montage"] < 0.6)
        a.reglages["coupe"] = std::round(std::clamp(cx.planCible, 1.8, 4.6) * 10) / 10;
    if (vd.motsSousTitre > 4) a.reglages["mots"] = 3;
    // Raisonnement, en clair : ce qui porte la vidéo, ce qui la tire vers le bas.
    std::string pour, contre;
    for (const auto& [k, w] : a.poids) {
        if (std::abs(w) < 0.05 || !par.contains(k)) continue;
        std::string& s = w > 0 ? pour : contre;
        if (std::count(s.begin(), s.end(), ',') >= 3) continue;
        s += (s.empty() ? "" : ", ") + std::string(par[k]->titre);
    }
    a.raisonnement = "Je la vois " + a.verdict + " (" + std::to_string(static_cast<int>(std::lround(a.p * 100))) + " % de chances d'être bonne)." +
                     (pour.empty() ? "" : " Pour : " + pour + ".") + (contre.empty() ? "" : " Contre : " + contre + ".");
    const auto& j = m["justesse"];
    if (j.size() >= 6) {
        int ok = 0;
        for (const auto& x : j) ok += x.value("ok", false);
        const int pct = static_cast<int>(std::lround(100.0 * ok / static_cast<double>(j.size())));
        a.raisonnement += " Mes " + std::to_string(j.size()) + " derniers pronostics étaient justes à " + std::to_string(pct) + " %" +
                          (pct < 50 ? " : je me méfie de mon propre avis." : ".");
    }
    return a;
}

// Garde la prédiction pour la comparer au vrai résultat.
inline void JugeNoterPrediction(nlohmann::json& m, const std::string& id, const JugeAvis& a, long long now) {
    JugeMemoireComplete(m);
    if (id.empty()) return;
    m["predictions"][id] = {{"p", a.p}, {"verdict", a.verdict}, {"valeurs", a.valeurs}, {"le", now}};
    if (m["predictions"].size() > 200) {  // les plus anciennes partent
        std::string vieux;
        long long t = 0;
        for (const auto& [k, x] : m["predictions"].items())
            if (vieux.empty() || x.value("le", 0LL) < t) vieux = k, t = x.value("le", 0LL);
        m["predictions"].erase(vieux);
    }
}

namespace juge_detail {
// Un pas de descente de gradient (logistique), tiré vers les poids de départ pour ne pas oublier ce qu'un pro sait.
inline double Pas(nlohmann::json& m, const std::map<std::string, double>& v, double y, double lr) {
    const double p = JugeProbabilite(m, v), err = y - p;
    std::map<std::string, double> prior;
    for (const auto& c : JugeCriteres()) prior[c.id] = c.prior;
    for (const auto& [k, x] : v) {
        if (!prior.contains(k)) continue;
        double w = m["poids"].value(k, prior[k]);
        w += lr * (err * (2 * x - 1) - 0.02 * (w - prior[k]));
        m["poids"][k] = std::clamp(w, -1.5, 2.5);
    }
    m["biais"] = std::clamp(m.value("biais", 0.0) + lr * 0.5 * err, -2.0, 2.0);
    return err;
}
// Ce que le juge a découvert : un critère qui compte bien plus (ou bien moins) que prévu.
inline std::vector<std::pair<std::string, std::string>> Decouvertes(nlohmann::json& m, const std::string& ou) {
    std::vector<std::pair<std::string, std::string>> out;
    for (const auto& c : JugeCriteres()) {
        const double w = m["poids"].value(c.id, c.prior);
        // Hystérésis : une découverte n'est dite qu'une fois, et ne s'efface que si le poids revient près du départ.
        const std::string avant = m["signales"].value(c.id, std::string{});
        std::string etat = avant;
        if (w >= c.prior * 1.8 + 0.1) etat = "plus";
        else if (w <= c.prior * 0.35) etat = "moins";
        else if (w >= c.prior * 0.7 && w <= c.prior * 1.4 + 0.05) etat.clear();
        if (etat == avant) continue;
        m["signales"][c.id] = etat;
        if (etat.empty()) continue;
        out.push_back({c.noeud, std::string("Mon juge a appris ") + ou + " que « " + c.titre + " » compte " +
                                    (etat == "plus" ? "beaucoup plus" : "bien moins") + " que je le pensais."});
    }
    return out;
}
}  // namespace juge_detail

struct JugeBilan {
    bool connu = false;
    double p = 0.5;
    std::string prevu, reel, texte;
    std::vector<std::pair<std::string, std::string>> lecons;  // (compétence, leçon) pour le skill tree
};

// Le vrai verdict d'une vidéo à 12 h : le juge compare, apprend et dit ce qu'il a compris.
inline JugeBilan JugeResultat(nlohmann::json& m, const std::string& id, const std::string& reel) {
    JugeMemoireComplete(m);
    JugeBilan b;
    b.reel = reel;
    if (!m["predictions"].contains(id) || (reel != "bonne" && reel != "moyenne" && reel != "mauvaise")) return b;
    auto& pr = m["predictions"][id];
    if (pr.value("appris", false)) return b;
    std::map<std::string, double> v;
    const nlohmann::json valeurs = pr.value("valeurs", nlohmann::json::object());
    for (const auto& [k, x] : valeurs.items())
        if (x.is_number()) v[k] = x.get<double>();
    b.connu = true;
    b.p = pr.value("p", 0.5);
    b.prevu = pr.value("verdict", std::string{});
    const double y = reel == "bonne" ? 1 : reel == "moyenne" ? 0.5 : 0;
    // Le pas diminue avec l'expérience : au début il apprend vite, ensuite une vidéo ne renverse plus tout.
    const int n = m.value("appris_soi", 0);
    juge_detail::Pas(m, v, y, std::max(0.06, 0.5 / std::sqrt(1.0 + n / 4.0)));
    pr["appris"] = true;
    pr["reel"] = reel;
    m["appris_soi"] = m.value("appris_soi", 0) + 1;
    m["justesse"].push_back({{"id", id}, {"prevu", b.prevu}, {"reel", reel}, {"ok", b.prevu == reel}});
    if (m["justesse"].size() > 30) m["justesse"].erase(m["justesse"].begin());
    b.texte = b.prevu == reel ? "Mon juge l'avait vue " + b.prevu + " : c'est ce qu'elle a fait."
                              : "Mon juge l'avait vue " + b.prevu + ", elle a été " + reel + " : je corrige mon jugement.";
    if (n + 1 >= 10) b.lecons = juge_detail::Decouvertes(m, "sur ma chaîne");  // pas de conclusion avant 10 vidéos
    return b;
}

// Une vidéo d'un autre compte, vue par la veille.
struct JugeExemple {
    std::string cle, accroche;
    double duree = -1, planMoyen = -1;
    double rang = -1;  // 0..1 : place de sa performance parmi les vidéos vues (1 = la meilleure)
};

// Les autres comptes : ce qui marche en ce moment entraîne aussi le juge (moins fort que SES chiffres) et bouge ses repères.
inline std::vector<std::pair<std::string, std::string>> JugeApprendreAutres(nlohmann::json& m, const std::vector<JugeExemple>& xs, int& appris) {
    JugeMemoireComplete(m);
    appris = 0;
    std::set<std::string> vus;
    for (const auto& k : m["vus_autres"])
        if (k.is_string()) vus.insert(k.get<std::string>());
    std::vector<double> plansTop;
    for (const auto& x : xs) {
        if (x.cle.empty() || x.rang < 0 || vus.contains(x.cle)) continue;
        if (x.rang >= 0.8 && x.planMoyen > 0) plansTop.push_back(x.planMoyen);
        std::map<std::string, double> v;
        JugeMesurerAccroche(x.accroche, v);
        if (x.planMoyen > 0) v["rythme_montage"] = juge_detail::Proche(x.planMoyen, m.value("plan_cible", 2.4), 0.9);
        if (v.empty()) continue;
        // seuls les deux bouts comptent : le haut (vraiment au-dessus) et le bas (vraiment en dessous)
        if (x.rang >= 0.8 || x.rang <= 0.4) {
            juge_detail::Pas(m, v, x.rang >= 0.8 ? 1.0 : 0.0, 0.1);
            ++appris;
        }
        m["vus_autres"].push_back(x.cle);
    }
    while (m["vus_autres"].size() > 600) m["vus_autres"].erase(m["vus_autres"].begin());
    if (plansTop.size() >= 3) {  // le rythme des meilleures vidéos du moment déplace le repère (doucement)
        std::ranges::sort(plansTop);
        const double med = plansTop[plansTop.size() / 2];
        m["plan_cible"] = std::round((0.7 * m.value("plan_cible", 2.4) + 0.3 * std::clamp(med, 1.0, 5.0)) * 100) / 100;
    }
    m["appris_autres"] = m.value("appris_autres", 0) + appris;
    return appris && m.value("appris_autres", 0) >= 30 ? juge_detail::Decouvertes(m, "en regardant les autres comptes")
                                                     : std::vector<std::pair<std::string, std::string>>{};
}

// Le juge décide-t-il de publier ? Sous ce seuil, la vidéo est refaite (ou abandonnée après les essais).
inline double JugeSeuil(const nlohmann::json& m) {
    // Un juge qui se trompe souvent est moins sévère : il ne jette pas une vidéo sur un avis peu fiable.
    const auto& j = m.contains("justesse") ? m["justesse"] : nlohmann::json::array();
    if (j.size() < 6) return 0.45;
    int ok = 0;
    for (const auto& x : j) ok += x.value("ok", false);
    return ok * 2 < static_cast<int>(j.size()) ? 0.35 : 0.45;
}

inline nlohmann::json JugeAvisJson(const JugeAvis& a) {
    nlohmann::json c = nlohmann::json::array();
    for (const auto& [k, w] : a.poids) c.push_back({{"critere", k}, {"mesure", std::round(a.valeurs.at(k) * 100) / 100}, {"poids", std::round(w * 100) / 100}});
    return {{"par", "omnis"}, {"p", std::round(a.p * 1000) / 1000}, {"note", a.note}, {"verdict", a.verdict}, {"raisonnement", a.raisonnement},
            {"corrections", a.corrections}, {"criteres", c}, {"reglages", a.reglages}};
}

}  // namespace companion
