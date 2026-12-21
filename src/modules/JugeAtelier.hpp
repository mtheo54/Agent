#pragma once
// Le juge d'OMNIS dans l'atelier, en mode autonome (contentJuge = "omnis") : Omnis Diffusion monte la vidéo et envoie
// ses mesures (durée, durée moyenne des plans, mots par sous-titre) dans un tour « final » marqué juge = omnis.
// Le juge valide le montage, ou change les réglages de montage de la proposition (bornés ensuite par Omnis Diffusion)
// et le renvoie au montage. Deux retouches au plus : au troisième passage, le montage sort tel quel.
// Pur (pas de modèle, pas de Windows) : utilisé par OMNIS (ContentStudio.cpp) et par le simulateur tools/sim/atelierstep.

#include "core/Juge.hpp"
#include "modules/Atelier.hpp"

namespace companion {

// Un script pas encore enregistré, pour le juge (temps estimés si la voix manque).
inline JugeVideo JugeDeScript(const Script& s, const std::string& format, const std::string& sujet, double cible, double duree) {
    JugeVideo v;
    v.format = format;
    v.sujet = sujet;
    v.titre = s.titre;
    v.accroche = s.accroche;
    v.cible = cible;
    double t = 0;
    for (const auto& l : s.lignes) {  // temps estimés si la voix n'est pas encore enregistrée
        const double d = content_detail::Words(l.voix) / kWordsPerSecond + 0.25;
        v.lignes.push_back({l.voix, l.ecran, l.t1 > 0 ? l.t0 : t, l.t1 > 0 ? l.t1 : t + d});
        t += d;
    }
    v.duree = duree > 0 ? duree : t;
    return v;
}

inline JugeVideo JugeVideoDeProp(const nlohmann::json& prop, double duree) {
    JugeVideo v;
    v.id = prop.value("id", std::string{});
    v.format = prop.value("format", std::string{});
    v.sujet = prop.value("sujet", std::string{});
    v.titre = prop.value("titre", std::string{});
    v.accroche = prop.value("accroche", std::string{});
    for (const auto& l : prop.value("lignes", nlohmann::json::array()))
        if (l.is_object()) v.lignes.push_back({l.value("voix", std::string{}), l.value("ecran", std::string{}), l.value("t0", 0.0), l.value("t1", 0.0)});
    v.duree = duree > 0 ? duree : prop.value("duree", 0.0);
    return v;
}

// Le dernier tour est-il un montage à juger par OMNIS lui-même ?
inline bool AtelierPourJuge(const nlohmann::json& aj) {
    return aj.is_object() && aj.value("etat", std::string{}) == "omnis" && aj.contains("tours") && aj["tours"].is_array() && !aj["tours"].empty() &&
           aj["tours"].back().value("etape", std::string{}) == "final" && aj["tours"].back().value("juge", std::string{}) == "omnis";
}

// Juge le montage ; renvoie true si la proposition a changé (réglages retouchés, version + 1). aj et prop sont mis à jour.
inline bool AtelierJugeAutonome(nlohmann::json& aj, nlohmann::json& prop, nlohmann::json& jugeMem, long long now, JugeAvis* sortie = nullptr) {
    JugeMemoireComplete(jugeMem);
    JugeContexte cx;
    cx.planCible = jugeMem.value("plan_cible", 2.4);
    const nlohmann::json mt = aj["tours"].back().value("montage", nlohmann::json::object());
    JugeVideo vd = JugeVideoDeProp(prop, mt.value("duree", 0.0));
    vd.planMoyen = mt.value("plan_moyen", -1.0);
    vd.motsSousTitre = mt.value("mots", -1.0);
    const JugeAvis av = Juger(vd, cx, jugeMem);
    int passages = 0;
    for (const auto& x : aj["tours"]) passages += x.value("juge", std::string{}) == "omnis";
    AtelierReponse r;
    r.lu = true;
    r.valide = av.reglages.empty() || passages >= 3;
    bool change = false;
    if (!r.valide) {
        for (const auto& [k, x] : av.reglages.items()) prop["montage"][k] = x;
        prop["version"] = prop.value("version", 1) + 1;
        std::string c;
        for (const auto& x : av.corrections) c += (c.empty() ? "" : " ") + x;
        r.objections = "Mon juge : " + (c.empty() ? std::string("rythme à reprendre.") : c);
        change = true;
    }
    AtelierTour t;
    t.etape = "final";
    AtelierConclure(aj, t, r, prop.value("version", 1), false, now);
    aj["tours"].back()["omnis"]["juge"] = JugeAvisJson(av);
    if (sortie) *sortie = av;
    return change;
}

}  // namespace companion
