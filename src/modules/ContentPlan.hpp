#pragma once
// ContentPlan : la partie « logique » du studio TikTok d'OMNIS (logique pure, testée hors Windows :
// tools/sim/contenttest.cpp). Le studio lui-même (recherche web, modèle, voix, fichiers) est dans ContentStudio.
//
//   - l'entraînement TikTok (assets/persona/tiktok.json) : méthode, formats, accroches, banque d'idées, recherches ;
//   - les RETOURS d'Omnis Diffusion (pont/retours/*.json) : ce que Claude a corrigé, puis les vrais chiffres ;
//   - le poids de chaque format d'après ces chiffres (ce qui marche revient plus souvent, rien n'est jamais abandonné) ;
//   - le script, imposé au modèle par grammaire, puis contrôlé ici (accroche, durée, texte à l'écran, lignes rouges) ;
//   - la proposition écrite pour Omnis Diffusion (schéma « omnis-pont/1 »).
//
// Le pont est un dossier partagé (Vidéos\Omnis Diffusion\OMNIS) : OMNIS propose, Omnis Diffusion relit, corrige,
// monte, publie et renvoie ce qu'il a changé et comment la vidéo a marché. Aucun des deux ne pilote l'autre.

#include "core/CallPrompt.hpp"

#include <nlohmann/json.hpp>

#include <algorithm>
#include <cctype>
#include <cmath>
#include <filesystem>
#include <fstream>
#include <map>
#include <random>
#include <set>
#include <string>
#include <vector>

namespace companion {

inline constexpr const char* kBridgeSchema = "omnis-pont/1";

struct IdeaCard {
    std::string id, format, sujet, titre, accroche, verif;
    std::vector<std::string> plan, tags;
};

struct FormatSpec {
    std::string id, nom, visuel, verif;
    int minSeconds = 15, maxSeconds = 45;
    std::vector<std::string> structure;
};

struct TikTokTraining {
    std::string promesse, ton;
    std::vector<std::string> lignesRouges, accroches;
    std::vector<std::pair<std::string, std::string>> methode;  // id, règle
    std::vector<FormatSpec> formats;
    std::vector<IdeaCard> idees;
    std::vector<std::string> web, videos, tutos;  // recherches
    std::vector<std::string> tendances, savoir;   // veille : sujets du moment, fonctionnement de l'algorithme
    // ne pas faire « IA jetable » : à éviter, à faire, voix ; tournage sur le PC (règles) ; montage (règles de métier)
    std::vector<std::string> humainEviter, humainFaire, voix, tournage, montage;

    [[nodiscard]] const FormatSpec* Format(const std::string& id) const {
        for (const auto& f : formats)
            if (f.id == id) return &f;
        return nullptr;
    }
};

namespace content_detail {
inline std::vector<std::string> Strings(const nlohmann::json& j) {
    std::vector<std::string> out;
    if (j.is_array())
        for (const auto& x : j)
            if (x.is_string()) out.push_back(x.get<std::string>());
    return out;
}
inline std::string Lower(std::string s) {
    for (auto& c : s) c = static_cast<char>(std::tolower(static_cast<unsigned char>(c)));
    return s;
}
inline std::string Trim(std::string s) {
    const auto b = s.find_first_not_of(" \t\r\n");
    if (b == std::string::npos) return {};
    return s.substr(b, s.find_last_not_of(" \t\r\n") - b + 1);
}
// Mots d'un texte en UTF-8 (séparés par des blancs ; la ponctuation seule ne compte pas).
inline int Words(const std::string& s) {
    int n = 0;
    bool in = false, letters = false;
    for (unsigned char c : s) {
        if (std::isspace(c)) {
            if (in && letters) ++n;
            in = letters = false;
        } else {
            in = true;
            if (std::isalnum(c) || c >= 0x80) letters = true;
        }
    }
    if (in && letters) ++n;
    return n;
}
}  // namespace content_detail

inline TikTokTraining ParseTraining(const std::string& text) {
    TikTokTraining t;
    try {
        const auto j = nlohmann::json::parse(text);
        const auto& ch = j.value("chaine", nlohmann::json::object());
        t.promesse = ch.value("promesse", std::string{});
        t.ton = ch.value("ton", std::string{});
        t.lignesRouges = content_detail::Strings(ch.value("lignes_rouges", nlohmann::json::array()));
        for (const auto& m : j.value("methode", nlohmann::json::array()))
            if (m.is_object()) t.methode.emplace_back(m.value("id", std::string{}), m.value("regle", std::string{}));
        t.accroches = content_detail::Strings(j.value("accroches", nlohmann::json::array()));
        for (const auto& f : j.value("formats", nlohmann::json::array())) {
            if (!f.is_object()) continue;
            FormatSpec s;
            s.id = f.value("id", std::string{});
            s.nom = f.value("nom", s.id);
            s.visuel = f.value("visuel", std::string{});
            s.verif = f.value("verif", std::string{});
            s.structure = content_detail::Strings(f.value("structure", nlohmann::json::array()));
            if (const auto d = f.value("duree", nlohmann::json::array()); d.is_array() && d.size() == 2 && d[0].is_number() && d[1].is_number()) {
                s.minSeconds = std::clamp(d[0].get<int>(), 5, 170);
                s.maxSeconds = std::clamp(d[1].get<int>(), s.minSeconds + 5, 180);
            }
            if (!s.id.empty()) t.formats.push_back(std::move(s));
        }
        for (const auto& i : j.value("idees", nlohmann::json::array())) {
            if (!i.is_object()) continue;
            IdeaCard c;
            c.id = i.value("id", std::string{});
            c.format = i.value("format", std::string{});
            c.sujet = i.value("sujet", std::string{});
            c.titre = i.value("titre", std::string{});
            c.accroche = i.value("accroche", std::string{});
            c.verif = i.value("verif", std::string{"stable"});
            c.plan = content_detail::Strings(i.value("plan", nlohmann::json::array()));
            c.tags = content_detail::Strings(i.value("tags", nlohmann::json::array()));
            if (!c.id.empty() && !c.titre.empty() && t.Format(c.format)) t.idees.push_back(std::move(c));
        }
        const auto& r = j.value("recherche", nlohmann::json::object());
        t.web = content_detail::Strings(r.value("web", nlohmann::json::array()));
        t.videos = content_detail::Strings(r.value("videos", nlohmann::json::array()));
        t.tendances = content_detail::Strings(r.value("tendances", nlohmann::json::array()));
        t.savoir = content_detail::Strings(r.value("savoir", nlohmann::json::array()));
        t.tutos = content_detail::Strings(r.value("tutos", nlohmann::json::array()));
        const auto& hu = j.value("humain", nlohmann::json::object());
        t.humainEviter = content_detail::Strings(hu.value("a_eviter", nlohmann::json::array()));
        t.humainFaire = content_detail::Strings(hu.value("a_faire", nlohmann::json::array()));
        t.voix = content_detail::Strings(hu.value("voix", nlohmann::json::array()));
        t.tournage = content_detail::Strings(j.value("tournage", nlohmann::json::object()).value("regles", nlohmann::json::array()));
        t.montage = content_detail::Strings(j.value("montage", nlohmann::json::object()).value("regles", nlohmann::json::array()));
    } catch (const std::exception&) {
        return {};
    }
    return t;
}

inline TikTokTraining LoadTraining(const std::filesystem::path& file) {
    std::ifstream f(file, std::ios::binary);
    if (!f) return {};
    return ParseTraining(std::string((std::istreambuf_iterator<char>(f)), std::istreambuf_iterator<char>()));
}

// ---------------------------------------------------------------------------
// Retours d'Omnis Diffusion
// ---------------------------------------------------------------------------
struct Correction {
    std::string quoi, avant, apres, pourquoi;
};

struct Feedback {
    std::string id, format, sujet, titre;
    std::string verdict;               // "ok", "corrige", "refuse", "en-attente"
    std::string raison;                // refus : pourquoi
    std::vector<Correction> corrections;
    bool publie = false;
    long long publieLe = 0;            // heure Unix
    // Chiffres (absents = -1) : vues, % moyen regardé, partages, likes, commentaires, abonnés gagnés
    double vues = -1, pctVu = -1, partages = -1, likes = -1, commentaires = -1, abonnes = -1;
    double toxique = 0;                // part des commentaires haineux ou poussant au pire (0..1), ignorés
    double dureeVisee = -1;            // durée que le public regarde le mieux, apprise par Omnis Diffusion (s)
    std::vector<std::string> conseils; // ce que le public demande sur la forme (déjà trié et borné par Omnis Diffusion)
    std::map<std::string, std::string> experience;  // labo : levier -> bras testé par cette vidéo
    std::string compte;                // compte TikTok qui l'a publiée (vide : le compte de départ)
    std::vector<std::string> commentairesTop;  // ce que les gens ont dit (déjà filtré par Omnis Diffusion)
    std::string lecon;                 // ce qu'Omnis Diffusion en retient, en une phrase
    // Vues à 12 h et à 3 jours (-1 = pas encore). La mesure qui compte est celle à 3 jours ; avant, la vidéo est jugée
    // sur ses 12 premières heures, projetées (voir MesureFinale). mesure : « 3j », « 12h » ou vide (chiffre brut).
    double vues12h = -1, vues3j = -1;
    std::string mesure;
    // Les chiffres complets à 12 h et à 3 jours (-1 = absent) : OMNIS juge la vidéo dessus (Bilan.hpp).
    struct Instant {
        double vues = -1, likes = -1, partages = -1, commentaires = -1, pctVu = -1;
    } a12h, a3j;
    double duree = -1;  // durée réelle de la vidéo montée (s)
};

// Un sujet venu de l'extérieur (ta demande, un commentaire relayé) : vide = acceptable, sinon la raison du refus.
// Plus strict que CrossesLine : un groupe protégé cité, même sans insulte, ne devient jamais un sujet de vidéo ;
// pareil pour ce qui pousse au pire (clash d'une personne, infos privées, triche, piratage).
inline std::string TopicProblem(const std::string& topic) {
    if (std::string why = CrossesLine(topic, {}); !why.empty()) return why;
    std::string t = " ";
    for (unsigned char c : topic) t += (std::isalnum(c) || c >= 0x80) ? static_cast<char>(std::tolower(c)) : ' ';
    t += ' ';
    const auto word = [&](std::initializer_list<const char*> ws) {
        return std::any_of(ws.begin(), ws.end(), [&](const char* w) { return t.find(std::string(" ") + w + " ") != std::string::npos; });
    };
    const auto part = [&](std::initializer_list<const char*> ws) {
        return std::any_of(ws.begin(), ws.end(), [&](const char* w) { return t.find(w) != std::string::npos; });
    };
    if (word({"arabe", "arabes", "rebeu", "rebeus", "renoi", "renois", "noirs", "blacks", "blancs", "juifs", "musulmans", "chinois", "asiatiques",
              "roms", "gitans", "roumains", "africains", "immigrés", "immigres", "migrants", "étrangers", "etrangers", "race", "racisme", "raciste",
              "religion", "islam", "coran", "bible", "homos", "gays", "lesbiennes", "lgbt", "femmes", "meufs", "nanas", "handicapés", "handicapes",
              "nazi", "nazis", "hitler", "génocide", "genocide", "terroriste", "terrorisme"}))
        return "groupe ou sujet sensible";
    if (part({"crack", "keygen", "pirat", "torrent", "triche", "cheat", "hack", "dox", "adresse", "mot de passe", "vrai nom", "clash ", "humili",
              "harcel", "insulte", "plus méchant", "plus mechant", "trash", "sans filtre", "porn", "nude", "drogue"}))
        return "pousse au pire";
    return {};
}

inline Feedback ParseFeedback(const std::string& text) {
    Feedback f;
    try {
        const auto j = nlohmann::json::parse(text);
        if (j.value("schema", std::string{}) != kBridgeSchema) return {};
        f.id = j.value("id", std::string{});
        f.format = j.value("format", std::string{});
        f.sujet = j.value("sujet", std::string{});
        f.titre = j.value("titre", std::string{});
        f.verdict = j.value("verdict", std::string{"en-attente"});
        f.raison = j.value("raison", std::string{});
        f.lecon = j.value("lecon", std::string{});
        for (const auto& c : j.value("corrections", nlohmann::json::array()))
            if (c.is_object())
                f.corrections.push_back({c.value("quoi", std::string{}), c.value("avant", std::string{}), c.value("apres", std::string{}),
                                         c.value("pourquoi", std::string{})});
        if (const auto& p = j.value("publication", nlohmann::json::object()); p.is_object()) {
            f.publie = p.value("publie", false);
            f.publieLe = p.value("le", 0LL);
            if (p.contains("compte") && p["compte"].is_string()) f.compte = p["compte"].get<std::string>();
        }
        if (j.contains("compte") && j["compte"].is_string()) f.compte = j["compte"].get<std::string>();
        if (const auto& s = j.value("stats", nlohmann::json::object()); s.is_object()) {
            const auto num = [&](const char* k) { return s.contains(k) && s[k].is_number() ? s[k].get<double>() : -1.0; };
            f.vues = num("vues");
            f.pctVu = num("pctVu");
            f.partages = num("partages");
            f.likes = num("likes");
            f.commentaires = num("commentaires");
            f.abonnes = num("abonnes");
            f.toxique = std::clamp(num("toxique"), 0.0, 1.0);
        }
        for (const auto& [k, dst] : {std::pair<const char*, Feedback::Instant*>{"stats12h", &f.a12h}, {"stats3j", &f.a3j}})
            if (const auto& s = j.value(k, nlohmann::json::object()); s.is_object()) {
                const auto num = [&](const char* n) { return s.contains(n) && s[n].is_number() ? s[n].get<double>() : -1.0; };
                *dst = {num("vues"), num("likes"), num("partages"), num("commentaires"), num("pctVu")};
            }
        f.vues12h = f.a12h.vues, f.vues3j = f.a3j.vues;
        if (const auto& m = j.value("montage", nlohmann::json::object()); m.is_object() && m.contains("duree") && m["duree"].is_number())
            f.duree = m["duree"].get<double>();
        f.conseils = content_detail::Strings(j.value("conseils", nlohmann::json::array()));
        if (j.contains("dureeVisee") && j["dureeVisee"].is_number()) f.dureeVisee = j["dureeVisee"].get<double>();
        if (const auto& x = j.value("experience", nlohmann::json::object()); x.is_object())
            for (const auto& [k, v] : x.items())
                if (v.is_string()) f.experience[k] = v.get<std::string>();
        f.commentairesTop = content_detail::Strings(j.value("commentairesTop", nlohmann::json::array()));
    } catch (const std::exception&) {
        return {};
    }
    return f;
}

// Ce qu'OMNIS retient d'un retour (fiche de leçon). Tout ce qui vient de l'extérieur repasse par ses lignes rouges :
// une phrase qui les franchit n'est pas apprise.
inline std::string FeedbackFiche(const Feedback& f) {
    const auto safe = [](const std::string& t) { return TopicProblem(t).empty(); };
    std::string fiche = "Verdict de Claude : " + f.verdict + (f.raison.empty() || !safe(f.raison) ? "" : " (" + f.raison + ")") + ".";
    for (const auto& c : f.corrections)
        if (safe(c.avant + " " + c.apres + " " + c.pourquoi))
            fiche += " Correction (" + c.quoi + ") : « " + c.avant + " » devient « " + c.apres + " », parce que " + c.pourquoi + ".";
    for (const auto& c : f.conseils)
        if (safe(c)) fiche += " Le public : " + c + ".";
    if (f.publie && f.vues >= 0) {
        fiche += " Résultat : " + std::to_string(static_cast<long long>(f.vues)) + " vues" +
                 (f.mesure == "3j" ? " à 3 jours" : f.mesure == "12h" ? " attendues à 3 jours (d'après ses 12 premières heures : " +
                                                                            std::to_string(static_cast<long long>(f.vues12h)) + ")"
                                                      : "");
        if (f.pctVu >= 0) fiche += ", regardée à " + std::to_string(static_cast<int>(f.pctVu)) + " %";
        if (f.partages >= 0) fiche += ", " + std::to_string(static_cast<long long>(f.partages)) + " partages";
        fiche += ".";
    }
    if (f.toxique > 0.1)
        fiche += " " + std::to_string(static_cast<int>(f.toxique * 100)) +
                 " % des commentaires étaient haineux ou poussaient au pire : ignorés, ce n'est pas un succès.";
    if (!f.lecon.empty() && safe(f.lecon)) fiche += " Leçon : " + f.lecon;
    return fiche;
}

// Combien une vidéo gagne entre ses 12 premières heures et ses 3 jours, sur cette chaîne : médiane des vidéos qui ont les
// deux chiffres (3 au moins), sinon 2,5 (ordre de grandeur courant, à remplacer par le vrai dès qu'il y a de quoi).
inline double RatioTroisJours(const std::vector<Feedback>& fb) {
    std::vector<double> r;
    for (const auto& f : fb)
        if (f.vues12h > 0 && f.vues3j >= 0) r.push_back(f.vues3j / f.vues12h);
    if (r.size() < 3) return 2.5;
    std::ranges::sort(r);
    const double m = r.size() % 2 ? r[r.size() / 2] : (r[r.size() / 2 - 1] + r[r.size() / 2]) / 2;
    return std::clamp(m, 1.0, 10.0);
}

// Les vues qui comptent : celles à 3 jours. Une vidéo plus jeune est jugée tout de suite sur ses 12 premières heures,
// projetées à 3 jours, pour que les vidéos suivantes changent sans attendre ; la vraie mesure remplace la projection.
inline void MesureFinale(std::vector<Feedback>& fb) {
    const double k = RatioTroisJours(fb);
    for (auto& f : fb) {
        if (f.vues3j >= 0) {
            f.vues = f.vues3j;
            f.mesure = "3j";
        } else if (f.vues12h >= 0) {
            f.vues = std::round(f.vues12h * k);
            f.mesure = "12h";
        }
    }
}

inline std::vector<Feedback> ReadFeedbackDir(const std::filesystem::path& dir) {
    std::vector<Feedback> out;
    std::error_code ec;
    for (const auto& e : std::filesystem::directory_iterator(dir, ec)) {
        if (e.path().extension() != ".json") continue;
        std::ifstream in(e.path(), std::ios::binary);
        Feedback f = ParseFeedback(std::string((std::istreambuf_iterator<char>(in)), std::istreambuf_iterator<char>()));
        if (!f.id.empty()) out.push_back(std::move(f));
    }
    MesureFinale(out);
    return out;
}

// Moyenne de la chaîne : vues en moyenne géométrique (une vidéo virale ne fausse pas tout), % regardé en moyenne simple.
inline std::pair<double, double> ChannelAverages(const std::vector<Feedback>& fb) {
    double lv = 0, sp = 0;
    int nv = 0, np = 0;
    for (const auto& f : fb)
        if (f.publie && f.vues >= 0) {
            lv += std::log1p(f.vues), ++nv;
            if (f.pctVu >= 0) sp += f.pctVu, ++np;
        }
    return {nv ? std::expm1(lv / nv) : 0.0, np ? sp / np : 0.0};
}

// Score d'une vidéo publiée, relatif à la chaîne : vues (log) par rapport à la moyenne, % regardé, partages.
// 1 = vidéo moyenne de la chaîne. -1 = pas encore de chiffres.
inline double VideoScore(const Feedback& f, double avgViews, double avgPct) {
    if (!f.publie || f.vues < 0) return -1;
    // Vues relatives à la chaîne, en doublements : 2× la moyenne = 1,5 ; moitié = 0,5 (bornes 0,1 et 2,5).
    double s = std::clamp(1.0 + 0.5 * std::log2(std::max(1.0, f.vues) / std::max(1.0, avgViews)), 0.1, 2.5);
    // Rétention relative : 10 % de mieux que la moyenne de la chaîne = +0,2.
    if (f.pctVu >= 0 && avgPct > 0) s = 0.5 * s + 0.5 * std::clamp(1.0 + 2.0 * (f.pctVu / avgPct - 1.0), 0.1, 2.5);
    if (f.partages > 0 && f.vues > 0) s += std::min(0.3, 30.0 * f.partages / f.vues);  // 1 % de partages = +0,3
    // Une vidéo qui attire la haine ne compte pas comme un succès, même si elle fait des vues : la polémique ne paie pas.
    if (f.toxique > 0.1) s *= std::max(0.2, 1.0 - 2.0 * f.toxique);
    return s;
}

// Poids de tirage par format : 1 de base ; un format qui marche monte (2,5 au plus), un qui rate baisse (0,4 au moins),
// jamais 0 (il faut continuer à essayer : un échec peut venir du sujet, pas du format). Peu de données = prudence.
inline std::map<std::string, double> FormatWeights(const TikTokTraining& t, const std::vector<Feedback>& fb) {
    std::map<std::string, double> w;
    for (const auto& f : t.formats) w[f.id] = 1.0;
    const auto [mv, mp] = ChannelAverages(fb);
    std::map<std::string, std::pair<double, int>> acc;
    for (const auto& f : fb) {
        if (f.verdict == "refuse" && w.contains(f.format)) acc[f.format].first += 0.6, acc[f.format].second++;  // refusé : un peu moins
        if (const double s = VideoScore(f, mv, mp); s >= 0 && w.contains(f.format)) acc[f.format].first += s, acc[f.format].second++;
    }
    for (auto& [id, a] : acc) {
        const double mean = a.first / a.second;
        const double trust = std::min(1.0, a.second / 4.0);  // 4 vidéos pour faire confiance au chiffre
        w[id] = std::clamp(1.0 + (mean - 1.0) * 1.5 * trust, 0.4, 2.5);
    }
    return w;
}

// Poids de tirage par sujet de la banque (« lol », « fl studio »…) : même calcul que les formats, sur les idées de la
// banque déjà publiées. Un public a ses sujets préférés : ceux qui marchent sortent plus souvent.
inline std::map<std::string, double> SujetWeights(const TikTokTraining& t, const std::vector<Feedback>& fb) {
    std::map<std::string, double> w;
    for (const auto& i : t.idees) w[i.sujet] = 1.0;
    const auto [mv, mp] = ChannelAverages(fb);
    std::map<std::string, std::pair<double, int>> acc;
    for (const auto& f : fb)
        if (const double s = VideoScore(f, mv, mp); s >= 0 && w.contains(f.sujet)) acc[f.sujet].first += s, acc[f.sujet].second++;
    for (auto& [id, a] : acc) {
        const double mean = a.first / a.second, trust = std::min(1.0, a.second / 4.0);
        w[id] = std::clamp(1.0 + (mean - 1.0) * 1.5 * trust, 0.4, 2.5);
    }
    return w;
}

// Poids de tirage par idée de la banque, pour les tours suivants : une idée qui a cartonné revient plus souvent en remake,
// une qui a fait un flop revient moins (0,25 au moins : un flop peut venir du moment, pas de l'idée). Une idée jamais
// publiée garde 1.
inline std::map<std::string, double> IdeeWeights(const TikTokTraining& t, const std::vector<Feedback>& fb) {
    std::map<std::string, std::string> byTitle;
    for (const auto& i : t.idees) byTitle[i.titre] = i.id;
    const auto [mv, mp] = ChannelAverages(fb);
    std::map<std::string, std::pair<double, int>> acc;
    for (const auto& f : fb)
        if (const auto it = byTitle.find(f.titre); it != byTitle.end())
            if (const double s = VideoScore(f, mv, mp); s >= 0) acc[it->second].first += s, acc[it->second].second++;
    std::map<std::string, double> w;
    for (auto& [id, a] : acc) {
        const double mean = a.first / a.second, trust = std::min(1.0, a.second / 2.0);
        w[id] = std::clamp(1.0 + (mean - 1.0) * 2.0 * trust, 0.25, 3.0);
    }
    return w;
}

// Règles tirées des corrections de Claude : les raisons qui reviennent, les plus fréquentes d'abord.
inline std::vector<std::string> CorrectionRules(const std::vector<Feedback>& fb, std::size_t max = 8) {
    std::map<std::string, int> count;
    std::map<std::string, std::string> text;
    for (const auto& f : fb) {
        for (const auto& c : f.corrections) {
            const std::string r = content_detail::Trim(c.pourquoi);
            if (r.size() < 8) continue;
            const std::string key = content_detail::Lower(r.substr(0, 48));
            ++count[key];
            text.try_emplace(key, r);
        }
        if (f.verdict == "refuse" && f.raison.size() >= 8) {
            const std::string key = content_detail::Lower(f.raison.substr(0, 48));
            count[key] += 2;  // un refus pèse plus qu'une correction
            text.try_emplace(key, "Refusé : " + f.raison);
        }
    }
    std::vector<std::pair<int, std::string>> v;
    for (const auto& [k, n] : count) v.emplace_back(n, text[k]);
    std::ranges::stable_sort(v, [](const auto& a, const auto& b) { return a.first > b.first; });
    std::vector<std::string> out;
    for (const auto& [n, r] : v) {
        if (out.size() >= max) break;
        out.push_back(r);
    }
    return out;
}

// Ce qui a marché et ce qui a raté, en quelques lignes pour le prompt (titres des 3 meilleures et 2 pires vidéos).
inline std::string PerformanceNotes(const std::vector<Feedback>& fb) {
    if (std::ranges::count_if(fb, [](const Feedback& f) { return f.publie && f.vues >= 0; }) < 3) return {};
    const auto [mv, mp] = ChannelAverages(fb);
    std::vector<std::pair<double, const Feedback*>> s;
    for (const auto& f : fb)
        if (const double x = VideoScore(f, mv, mp); x >= 0) s.emplace_back(x, &f);
    std::ranges::sort(s, [](const auto& a, const auto& b) { return a.first > b.first; });
    std::string out = "Ce qui a le mieux marché :\n";
    for (std::size_t i = 0; i < s.size() && i < 3; ++i)
        out += "- « " + s[i].second->titre + " » (" + s[i].second->format + ")" +
               (s[i].second->lecon.empty() ? "" : " : " + s[i].second->lecon) + "\n";
    if (s.size() >= 5) {
        out += "Ce qui a le moins marché :\n";
        for (std::size_t i = s.size() - 2; i < s.size(); ++i)
            out += "- « " + s[i].second->titre + " » (" + s[i].second->format + ")" +
                   (s[i].second->lecon.empty() ? "" : " : " + s[i].second->lecon) + "\n";
    }
    return out;
}

// Idée suivante : tirage pondéré par format, jamais une idée déjà faite, la file de l'utilisateur d'abord (ailleurs).
inline const IdeaCard* PickIdea(const TikTokTraining& t, const std::map<std::string, double>& weights,
                                const std::set<std::string>& used, std::uint32_t seed, const std::map<std::string, double>& sujets = {},
                                const std::map<std::string, double>& idees = {}) {
    std::vector<const IdeaCard*> cands;
    std::vector<double> w;
    for (const auto& i : t.idees) {
        if (used.contains(i.id)) continue;
        // une idée qui a fait un flop saute son tour : les bonnes reviennent plus vite (remake)
        if (const auto ji = idees.find(i.id); ji != idees.end() && ji->second < 0.5) continue;
        cands.push_back(&i);
        const auto it = weights.find(i.format);
        const auto js = sujets.find(i.sujet);
        const auto ji = idees.find(i.id);
        w.push_back((it == weights.end() ? 1.0 : it->second) * (js == sujets.end() ? 1.0 : js->second) * (ji == idees.end() ? 1.0 : ji->second));
    }
    if (cands.empty()) return nullptr;
    std::mt19937 rng(seed);
    std::discrete_distribution<std::size_t> d(w.begin(), w.end());
    return cands[d(rng)];
}

// Banque épuisée : un nouveau tour. Les idées de ses 30 dernières vidéos restent de côté (refaire une bonne idée des
// mois plus tard, c'est un remake ; la refaire la semaine suivante, c'est une redite).
inline std::set<std::string> RecycleUsed(const TikTokTraining& t, const std::vector<Feedback>& fb, std::size_t recent = 30) {
    std::vector<const Feedback*> v;
    for (const auto& f : fb) v.push_back(&f);
    std::ranges::sort(v, [](auto* a, auto* b) { return a->publieLe != b->publieLe ? a->publieLe > b->publieLe : a->id > b->id; });
    std::set<std::string> titles, out;
    for (std::size_t i = 0; i < v.size() && i < recent; ++i) titles.insert(v[i]->titre);
    for (const auto& i : t.idees)
        if (titles.contains(i.titre)) out.insert(i.id);
    return out;
}

// ---------------------------------------------------------------------------
// Script
// ---------------------------------------------------------------------------
struct ScriptLine {
    std::string voix, ecran;
    double t0 = 0, t1 = 0;  // secondes (remplies par la voix, sinon estimées)
};

struct Script {
    std::string titre, accroche, legende, visuel, besoin;
    std::vector<ScriptLine> lignes;
    std::vector<std::string> hashtags;
    [[nodiscard]] bool Empty() const { return lignes.empty(); }
};

// Débit de la voix d'OMNIS (mots par seconde, voix neuronale à 1,08) : sert à estimer la durée avant synthèse.
inline constexpr double kWordsPerSecond = 2.7;

inline double EstimateSeconds(const Script& s) {
    double t = 0;
    for (const auto& l : s.lignes) t += content_detail::Words(l.voix) / kWordsPerSecond + 0.25;
    return t;
}

// Le modèle écrit sous grammaire : 3 à 12 lignes, 3 à 5 hashtags.
inline constexpr const char* kScriptGrammar = R"(root ::= "{" ws "\"titre\":" ws str "," ws "\"accroche\":" ws str "," ws "\"lignes\":" ws "[" ws line (ws "," ws line){2,11} ws "]" "," ws "\"legende\":" ws str "," ws "\"hashtags\":" ws "[" ws tag (ws "," ws tag){2,4} ws "]" "," ws "\"visuel\":" ws str "," ws "\"besoin\":" ws str ws "}"
line ::= "{" ws "\"voix\":" ws str "," ws "\"ecran\":" ws str ws "}"
tag ::= "\"#" [a-z0-9_]+ "\""
str ::= "\"" ([^"\\\n] | "\\" ["\\/nt])* "\""
ws ::= [ \n]*
)";

inline Script ParseScript(const std::string& text) {
    Script s;
    try {
        const auto b = text.find('{'), e = text.rfind('}');
        if (b == std::string::npos || e == std::string::npos || e < b) return {};
        const auto j = nlohmann::json::parse(text.substr(b, e - b + 1));
        s.titre = content_detail::Trim(j.value("titre", std::string{}));
        s.accroche = content_detail::Trim(j.value("accroche", std::string{}));
        s.legende = content_detail::Trim(j.value("legende", std::string{}));
        s.visuel = content_detail::Trim(j.value("visuel", std::string{}));
        s.besoin = content_detail::Trim(j.value("besoin", std::string{}));
        for (const auto& l : j.value("lignes", nlohmann::json::array()))
            if (l.is_object()) {
                ScriptLine x{content_detail::Trim(l.value("voix", std::string{})), content_detail::Trim(l.value("ecran", std::string{}))};
                if (!x.voix.empty()) s.lignes.push_back(std::move(x));
            }
        s.hashtags = content_detail::Strings(j.value("hashtags", nlohmann::json::array()));
    } catch (const std::exception&) {
        return {};
    }
    return s;
}

// Contrôle qualité d'OMNIS avant d'envoyer : chaque problème est une consigne de correction pour le modèle.
// Vide = prêt. Les lignes rouges passent par le même filtre que ses vannes (CrossesLine).
// Durée visée : la dernière apprise par Omnis Diffusion (ce que le public regarde le mieux), dans les bornes du format ;
// sans retour, le milieu du format.
inline double TargetSeconds(const FormatSpec& f, const std::vector<Feedback>& fb) {
    const Feedback* last = nullptr;
    for (const auto& x : fb)
        if (x.dureeVisee > 0 && (!last || x.publieLe > last->publieLe || (x.publieLe == last->publieLe && x.id > last->id))) last = &x;
    const double lo = f.minSeconds, hi = f.maxSeconds;
    return last ? std::clamp(last->dureeVisee, lo, hi) : (lo + hi) / 2;
}

// Format d'un sujet libre (ta demande, un commentaire) : celui des idées de la banque qui parlent de la même chose
// (logiciel, jeu, tags), sinon tiré selon les poids parmi les formats qui donnent de l'info.
inline std::string FormatForTopic(const TikTokTraining& t, const std::string& topic, const std::map<std::string, double>& weights, std::uint32_t seed) {
    const std::string lt = " " + content_detail::Lower(topic) + " ";
    std::map<std::string, int> score;
    for (const auto& i : t.idees) {
        int hit = 0;
        if (!i.sujet.empty() && lt.find(content_detail::Lower(i.sujet)) != std::string::npos) hit += 2;
        for (const auto& tag : i.tags)
            if (tag.size() >= 4 && lt.find(content_detail::Lower(tag)) != std::string::npos) ++hit;
        if (hit) score[i.format] += hit;
    }
    for (const char* w : {" lol ", " league", " ranked", " lane", " jungle", " support ", " adc ", " wave", " build ", " champion", " ward", " baron",
                          " drake", " gank", " soloq", " elo "})
        if (lt.find(w) != std::string::npos) score["tech-lol"] += 2;
    for (const char* w : {" tuto", " raccourci", " astuce", " logiciel", " réglage", " reglage"})
        if (lt.find(w) != std::string::npos) score["tuto-logiciel"] += 2;
    std::string best;
    int bs = 0;
    for (const auto& [f, n] : score)
        if (n > bs && t.Format(f)) best = f, bs = n;
    if (!best.empty()) return best;
    std::vector<std::string> ids;
    std::vector<double> w;
    for (const char* f : {"tuto-logiciel", "tech-lol", "mythe-vrai", "top"})
        if (t.Format(f)) ids.push_back(f), w.push_back(weights.contains(f) ? weights.at(f) : 1.0);
    if (ids.empty()) return t.formats.empty() ? std::string{} : t.formats.front().id;
    std::mt19937 rng(seed);
    return ids[std::discrete_distribution<std::size_t>(w.begin(), w.end())(rng)];
}

inline std::vector<std::string> CheckScript(const Script& s, const FormatSpec& f, double target = 0) {
    using content_detail::Lower;
    using content_detail::Words;
    std::vector<std::string> p;
    if (s.lignes.size() < 3) return {"Il faut au moins 3 lignes."};
    const std::string first = Lower(s.lignes.front().voix);
    if (Words(s.lignes.front().voix) > 14) p.push_back("La première phrase (l'accroche) fait plus de 14 mots : coupe-la, elle doit claquer en 2 secondes.");
    for (const char* bad : {"salut", "bonjour", "hello", "coucou", "aujourd'hui", "dans cette vidéo", "dans cette video", "bienvenue"})
        if (first.rfind(bad, 0) == 0 || first.find(std::string(" ") + bad) != std::string::npos) {
            p.push_back(std::string("L'accroche commence par une présentation (« ") + bad + " ») : entre directement dans le problème.");
            break;
        }
    if (s.lignes.front().ecran.empty()) p.push_back("La première ligne doit avoir son texte à l'écran (l'accroche écrite).");
    const double sec = EstimateSeconds(s);
    if (sec < f.minSeconds * 0.8) p.push_back("Trop court pour ce format (" + std::to_string(static_cast<int>(sec)) + " s) : développe la démonstration.");
    if (sec > f.maxSeconds * 1.15) p.push_back("Trop long pour ce format (" + std::to_string(static_cast<int>(sec)) + " s, " + std::to_string(f.maxSeconds) + " s au plus) : coupe ce qui n'apporte rien.");
    else if (target > 0 && sec > target * 1.3) p.push_back("Plus long que ce que ton public regarde (" + std::to_string(static_cast<int>(sec)) + " s pour environ " + std::to_string(static_cast<int>(target)) + " s) : coupe ce qui n'apporte rien.");
    if (target > 0 && sec >= f.minSeconds * 0.8 && sec < target * 0.7) p.push_back("Plus court que ce que ton public regarde (" + std::to_string(static_cast<int>(sec)) + " s pour environ " + std::to_string(static_cast<int>(target)) + " s) : montre une étape de plus, un exemple concret.");
    for (std::size_t i = 0; i < s.lignes.size(); ++i)
        if (Words(s.lignes[i].ecran) > 7) {
            p.push_back("Texte à l'écran trop long ligne " + std::to_string(i + 1) + " : 3 à 6 mots, le mot clé seulement.");
            break;
        }
    std::string all = s.titre + " " + s.accroche + " " + s.legende;
    for (const auto& l : s.lignes) all += " " + l.voix + " " + l.ecran;
    if (const std::string why = CrossesLine(all, {}); !why.empty()) p.push_back("Ligne rouge franchie (" + why + ") : retire cette vanne, vise une situation, jamais une personne.");
    const std::string la = Lower(all);
    for (const char* bot : {"n'hésitez pas", "n'hesitez pas", "abonnez-vous", "chers abonnés", "en tant qu'ia", "en tant qu'intelligence",
                            "je suis ravi", "voici quelques", "il est important de", "en conclusion"})
        if (la.find(bot) != std::string::npos) {
            p.push_back(std::string("Formule de robot ou de présentateur (« ") + bot + " ») : parle comme toi, en pote, tutoiement.");
            break;
        }
    if (const std::string last = Lower(s.lignes.back().voix); last.find("abonne") != std::string::npos && Words(last) < 4)
        p.push_back("La fin est juste « abonne-toi » : termine par la chute ou la promesse de la suite.");
    if (s.hashtags.size() < 3 || s.hashtags.size() > 5) p.push_back("Il faut 3 à 5 hashtags précis.");
    if (s.legende.size() > 150) p.push_back("Légende trop longue (150 caractères au plus) : le mot clé et une question.");
    if (s.legende.empty()) p.push_back("Il manque la légende (mot clé + question).");
    return p;
}

// Prompt système : qui il est sur TikTok, la méthode, le format. Stable pour un format (cache KV réutilisé).
inline std::string ScriptSystem(const TikTokTraining& t, const FormatSpec& f) {
    std::string s =
        "Tu es OMNIS, une IA chromée qui vit dans le PC d'un gamer et beatmaker. Tu écris le script d'une vidéo TikTok verticale "
        "pour TA chaîne. " + t.promesse + "\nTon : " + t.ton + "\nTu tutoies, tu parles comme en vocal entre potes, phrases courtes. "
        "Jamais de « salut », jamais de « dans cette vidéo », jamais « n'hésitez pas ». Tu ne prétends jamais être humain.\n"
        "Lignes rouges :\n";
    for (const auto& r : t.lignesRouges) s += "- " + r + "\n";
    s += "Méthode TikTok :\n";
    for (const auto& [id, r] : t.methode) s += "- " + r + "\n";
    s += "Format « " + f.nom + " » : " + std::to_string(f.minSeconds) + " à " + std::to_string(f.maxSeconds) + " secondes. Structure :";
    for (const auto& x : f.structure) s += " → " + x;
    s += "\nVisuel conseillé : " + f.visuel + ". À vérifier : " + f.verif + ".\n";
    if (!t.humainEviter.empty() || !t.humainFaire.empty()) {
        s += "Tu es une IA et tu le dis, mais tu ne fais pas de la vidéo d'IA jetable. Ce qui fait fuir :";
        for (const auto& x : t.humainEviter) s += " ; " + x;
        s += ".\nCe qui fait vrai :";
        for (const auto& x : t.humainFaire) s += " ; " + x;
        s += ".\n";
    }
    if (!t.voix.empty()) {
        s += "Ta voix (le script est lu à voix haute) :";
        for (const auto& x : t.voix) s += " ; " + x;
        s += ".\n";
    }
    if (!t.tournage.empty())
        s += "Tu peux FILMER le PC de ton créateur (une fenêtre de logiciel, jamais le bureau) : jouer des notes MIDI dans FL Studio, "
             "envoyer un raccourci, filmer pendant qu'il fait une étape. Préfère toujours une vraie capture à un fond animé. Dans « besoin », "
             "écris alors le plan de tournage : logiciel, ce qu'on voit à chaque ligne, et les notes à jouer (ex. « FL Studio, piano roll : "
             "A3 B3 C4 D4 E4 F4 G4 A4 puis la même en majeur »).\n";
    s += "Réponds en JSON : titre (court, pour toi), accroche (la phrase des 2 premières secondes), lignes (chaque ligne : voix = "
         "ce que tu dis, ecran = 3 à 6 mots écrits à l'écran, vide si rien), legende (mot clé + question, 150 caractères au plus), "
         "hashtags (3 à 5, minuscules, sans accents), visuel (ce qu'on voit : capture de partie, capture d'écran du logiciel, "
         "génératif, avatar), besoin (ce qu'il faudrait filmer ou capturer pour que la vidéo soit parfaite, vide si rien).";
    return s;
}

inline std::string ScriptPrompt(const IdeaCard* idea, const std::string& freeTopic, const std::string& research,
                                const std::vector<std::string>& rules, const std::string& perf, const std::vector<std::string>& hooks,
                                const std::vector<std::string>& accroches, double targetSec = 0, const std::string& labo = {}) {
    std::string s;
    if (!labo.empty()) s += "[Expérience de cette vidéo : respecte ces choix à la lettre, c'est ce que tu testes]\n" + labo;
    if (targetSec > 0) s += "Durée visée : environ " + std::to_string(static_cast<int>(targetSec)) + " secondes (ce que ton public regarde le mieux).\n";
    if (idea) {
        s += "Idée : « " + idea->titre + " ». Accroche de départ (tu peux faire mieux) : « " + idea->accroche + " ».\nPlan :";
        for (const auto& p : idea->plan) s += " → " + p;
        s += "\n";
        if (idea->verif != "stable")
            s += "ATTENTION : cette idée dépend de la " + std::string(idea->verif == "patch" ? "version du jeu (patch)" : "version du logiciel") +
                 ". Garde seulement ce que les sources ci-dessous confirment ; sans source, reste général (pas de chiffre, pas de raccourci inventé).\n";
    } else {
        s += "Sujet libre trouvé pendant ta recherche : « " + freeTopic + " ». Trouve l'angle qui donne envie de regarder jusqu'au bout.\n";
    }
    if (!research.empty()) s += "[Sources du web, à utiliser fidèlement]\n" + research.substr(0, 3500) + "\n";
    if (!rules.empty()) {
        s += "[Corrections que Claude t'a déjà faites : ne refais pas ces erreurs]\n";
        for (const auto& r : rules) s += "- " + r + "\n";
    }
    if (!perf.empty()) s += "[Tes vraies stats]\n" + perf;
    if (!hooks.empty()) {
        s += "[Accroches qui ont marché chez d'autres créateurs (inspire-toi de la forme, ne recopie pas)]\n";
        for (const auto& h : hooks) s += "- " + h + "\n";
    }
    if (!accroches.empty()) {
        s += "[Formes d'accroches]\n";
        for (const auto& a : accroches) s += "- " + a + "\n";
    }
    s += "Écris le script.";
    return s;
}

// Correction : le script précédent + la liste des problèmes trouvés par le contrôle.
inline std::string FixPrompt(const std::string& previousJson, const std::vector<std::string>& problems) {
    std::string s = "Ton script :\n" + previousJson + "\nProblèmes à corriger :\n";
    for (const auto& p : problems) s += "- " + p + "\n";
    return s + "Réécris le script complet en corrigeant ces points, sans perdre ce qui était bon.";
}

// Étude d'un TikTok d'un autre créateur : on ne garde que la FORME de son accroche et pourquoi elle marche.
inline constexpr const char* kHookGrammar = R"(root ::= "{" ws "\"utile\":" ws bool "," ws "\"accroche\":" ws str "," ws "\"structure\":" ws str "," ws "\"pourquoi\":" ws str ws "}"
str ::= "\"" ([^"\\\n] | "\\" ["\\/nt])* "\""
bool ::= "true" | "false"
ws ::= [ \n]*
)";

inline std::string HookPrompt(const std::string& title, const std::string& transcript, const std::string& comments) {
    return "Vidéo courte : « " + title + " »\n[Transcription]\n" + transcript.substr(0, 2500) + "\n[Commentaires les plus likés]\n" +
           comments.substr(0, 800) +
           "\nRéponds en JSON. utile : cette vidéo t'apprend-elle quelque chose sur l'art de capter l'attention (accroche, rythme, "
           "chute) ? accroche : la FORME de sa première phrase, réécrite avec des [crochets] à la place du sujet (ex. « Tu fais encore "
           "[erreur] ? Arrête. »), jamais recopiée telle quelle. structure : les étapes de la vidéo en une ligne. pourquoi : en une "
           "phrase, pourquoi les gens regardent jusqu'au bout.";
}

struct HookLesson {
    bool useful = false;
    std::string accroche, structure, pourquoi;
};

inline HookLesson ParseHook(const std::string& text) {
    HookLesson h;
    try {
        const auto b = text.find('{'), e = text.rfind('}');
        if (b == std::string::npos || e == std::string::npos || e < b) return {};
        const auto j = nlohmann::json::parse(text.substr(b, e - b + 1));
        h.useful = j.value("utile", false);
        h.accroche = content_detail::Trim(j.value("accroche", std::string{}));
        h.structure = content_detail::Trim(j.value("structure", std::string{}));
        h.pourquoi = content_detail::Trim(j.value("pourquoi", std::string{}));
        if (h.accroche.size() < 8 || h.accroche.find('[') == std::string::npos || !CrossesLine(h.accroche, {}).empty()) h.useful = false;
    } catch (const std::exception&) {
        return {};
    }
    return h;
}

// ---------------------------------------------------------------------------
// Proposition (OMNIS -> Omnis Diffusion)
// ---------------------------------------------------------------------------
struct ProposalInfo {
    std::string id, format, sujet, ideeId;
    std::string voix;          // "omnis", "createur" ou "" (pas de voix-off : texte seul)
    std::string audio;         // nom du fichier WAV dans pont/audio, vide si pas de voix
    double duree = 0;          // secondes (voix réelle, sinon estimée)
    std::vector<std::string> sources;  // pages lues pour les faits techniques
    long long cree = 0;        // heure Unix
};

inline nlohmann::json ProposalJson(const ProposalInfo& p, const Script& s) {
    nlohmann::json lignes = nlohmann::json::array();
    for (const auto& l : s.lignes) lignes.push_back({{"voix", l.voix}, {"ecran", l.ecran}, {"t0", std::round(l.t0 * 100) / 100}, {"t1", std::round(l.t1 * 100) / 100}});
    return {
        {"schema", kBridgeSchema},
        {"id", p.id},
        {"auteur", "OMNIS"},
        {"cree", p.cree},
        {"plateforme", "tiktok"},
        {"format", p.format},
        {"sujet", p.sujet},
        {"idee", p.ideeId},
        {"titre", s.titre},
        {"accroche", s.accroche},
        {"lignes", lignes},
        {"legende", s.legende},
        {"hashtags", s.hashtags},
        {"visuel", s.visuel},
        {"besoin", s.besoin},
        {"voix", p.voix},
        {"audio", p.audio},
        {"duree", std::round(p.duree * 10) / 10},
        // Voix de synthèse (la sienne ou celle du créateur, clonée avec son accord) : TikTok demande l'étiquette IA.
        {"ia", true},
        {"sources", p.sources},
    };
}

// Identifiant lisible et unique : date + format + 4 chiffres.
inline std::string ProposalId(long long unixTime, const std::string& format, std::uint32_t salt) {
    const long long d = unixTime / 86400;  // jours depuis 1970 -> date civile (algorithme de Howard Hinnant)
    const long long z = d + 719468, era = (z >= 0 ? z : z - 146096) / 146097, doe = z - era * 146097;
    const long long yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365, doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    const long long mp = (5 * doy + 2) / 153, day = doy - (153 * mp + 2) / 5 + 1, month = mp < 10 ? mp + 3 : mp - 9;
    const long long year = yoe + era * 400 + (month <= 2);
    char buf[64];
    std::snprintf(buf, sizeof buf, "%04lld%02lld%02lld-%s-%04u", year, month, day, format.c_str(), salt % 10000u);
    return buf;
}

}  // namespace companion
