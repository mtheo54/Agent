// Banc d'essai de la partie test d'OMNIS, avec son VRAI code et son VRAI cerveau local (llama.cpp + un modèle Qwen) :
//   1. la sortie de la vraie veille (pont/veille/videos.jsonl, faite sur le faux TikTok de partietest/faux_tiktok.py) ;
//   2. EtudierExemples (le même appel que ContentStudio) : jugement, fiches, chantier ; comparé à la vérité du site ;
//   3. les leçons rangées dans son vrai skill tree (assets/arbre) ;
//   4. le chantier : 3 versions écrites par son cerveau, chacune contrôlée (CheckScript), jugée (Juge.hpp) et testée
//      contre la recette (JugerEssai), comme dans ContentStudio ; la décision de sortir ou non.
// Construit et lancé par tools/sim/partietest/lancer.sh. Écrit un rapport en Markdown.
// Usage : partietest assets pont modele.gguf verite.json rapport.md [threads]
#include "core/ArbreVivant.hpp"
#include "core/Juge.hpp"
#include "core/LocalBrain.hpp"
#include "modules/Exemples.hpp"
#include "modules/JugeAtelier.hpp"
#include "modules/Lab.hpp"

#include <chrono>
#include <cstdio>
#include <fstream>
#include <sstream>

using namespace companion;
namespace fs = std::filesystem;

static std::string Lire(const fs::path& p) {
    std::ifstream f(p, std::ios::binary);
    return f ? std::string((std::istreambuf_iterator<char>(f)), std::istreambuf_iterator<char>()) : std::string{};
}
static std::string Num(const std::string& url) {  // « …/video/2003 » -> « /video/2003 »
    const auto k = url.rfind("/video/");
    return k == std::string::npos ? url : url.substr(k);
}

int main(int argc, char** argv) {
    if (argc < 6) {
        std::fprintf(stderr, "usage : partietest assets pont modele.gguf verite.json rapport.md [threads]\n");
        return 2;
    }
    const fs::path assets = argv[1], pont = argv[2], modele = argv[3];
    const nlohmann::json verite = nlohmann::json::parse(Lire(argv[4]), nullptr, false);
    const int threads = argc > 6 ? std::atoi(argv[6]) : 4;
    const long long now = std::chrono::duration_cast<std::chrono::seconds>(std::chrono::system_clock::now().time_since_epoch()).count();
    std::string R;  // le rapport
    auto ligne = [&](const std::string& s) { R += s + "\n"; std::printf("%s\n", s.c_str()); std::fflush(stdout); };

    const TikTokTraining training = LoadTraining(assets / "persona" / "tiktok.json");
    const LabConfig lab = LoadLab(assets / "persona" / "tiktok.json");
    std::vector<std::string> textes;  // exactement comme ContentStudio::RunExemples
    for (const auto& i : training.idees) {
        textes.push_back(i.sujet);
        for (const auto& t : i.tags) textes.push_back(t);
    }
    for (const auto& f : training.formats) textes.push_back(f.nom);
    textes.push_back(Lire(pont / "veille" / "requetes.txt"));

    // ---- 1-2. étude
    nlohmann::json st;
    const std::string jsonl = Lire(pont / "veille" / "videos.jsonl");
    const EtudeExemples e = EtudierExemples(st, jsonl, textes, {}, now);
    ligne("# Essai de la partie test d'OMNIS (vrai code, vrai cerveau local)\n");
    ligne(std::format("## 1. Étude des vidéos vues par la veille\n\n{} vidéos jugées, {} utiles, {} parfaites. OMNIS dit : « {} »\n", e.nouvelles, e.utiles,
                      e.parfaites, e.report));
    // toutes les vidéos, y compris les inutiles (rejugées ici pour le tableau)
    std::vector<ExempleVideo> vus;
    {
        std::istringstream in(jsonl);
        for (std::string l; std::getline(in, l);)
            if (auto v = LireExemple(nlohmann::json::parse(l, nullptr, false)); !v.url.empty()) vus.push_back(v);
    }
    const ExempleContexte cx = ContexteExemples(vus, textes);
    ligne("| Vidéo | Vérité attendue | Verdict d'OMNIS | Types | Perf | Qualité | Potentiel | Niche | Accroche | Rythme | Coupes vues | Parole entendue | Commentaires lus |");
    ligne("|---|---|---|---|---|---|---|---|---|---|---|---|---|");
    int justes = 0, total = 0;
    for (const auto& v : vus) {
        const ExempleNote n = NoterExemple(v, cx);
        const std::string attendu = verite.is_object() ? verite.value(Num(v.url), std::string{"?"}) : "?";
        // ce qui compte : une vidéo est prise pour ce qu'elle est (parfaite, pépite…) ou au moins rangée du bon côté
        const bool juste = attendu == n.verdict || (attendu == "inspiration" && n.A("inspiration")) || (attendu == "tendance" && (n.A("tendance") || n.verdict == "utile")) ||
                           (attendu == "risquee" && n.A("risquee") && n.verdict != "parfaite") || (attendu == "inutile" && n.verdict == "inutile");
        justes += juste, ++total;
        std::string types;
        for (const auto& t : n.types) types += (types.empty() ? "" : ", ") + t;
        const auto c = [&](const char* k) { return n.criteres.contains(k) ? std::format("{:.1f}", n.criteres.at(k) * 10) : std::string{"-"}; };
        ligne(std::format("| {} | {} | {}{} | {} | {} | {} | {} | {} | {} | {} | {} | {} | {} |", Num(v.url), attendu, n.verdict, juste ? "" : " ✗", types.empty() ? "-" : types,
                          c("perf"), c("qualite"), c("potentiel"), c("niche"), c("accroche"), c("rythme"), v.coupesT.size(), v.transcription.empty() ? "non" : "oui",
                          v.commentaires.size()));
    }
    ligne(std::format("\n**{} sur {} vidéos rangées comme attendu.**\n", justes, total));

    // fiche de la meilleure vidéo
    if (!st["fiches"].empty()) {
        const auto& f = st["fiches"][0];
        ligne("### Ce qu'il a compris de la mieux notée\n");
        ligne("Accroche entendue : « " + f.value("accroche", std::string{}) + " » (type « " + f.value("accroche_type", std::string{}) + " »)\n");
        for (const auto& p : f.value("pourquoi", nlohmann::json::array())) ligne("- " + p.get<std::string>());
        ligne("\nRecette pour son labo : `" + f.value("recette", nlohmann::json::object()).dump() + "`\n");
    }

    // ---- 3. skill tree
    Arbre arbre = LoadArbreDossier(assets / "arbre");
    nlohmann::json appris = nlohmann::json::object();
    if (!arbre.Empty()) ArbreAppliquer(arbre, appris);
    ligne("## 2. Ce qui va dans son skill tree\n");
    int rangees = 0;
    for (const auto& [noeud, texte, source] : e.arbre) {
        const std::string n = arbre.Empty() ? noeud : ArbreNoeudPour(arbre, texte, noeud);
        const bool ok = !arbre.Empty() && ArbreApprendre(appris, &arbre, n, texte, source, now);
        rangees += ok;
        ligne(std::format("- **{}**{} : {}", n, ok ? "" : " (pas gardée)", texte));
    }
    ligne(std::format("\n{} leçon(s) rangée(s) dans le vrai arbre.\n", rangees));

    // ---- 4. chantier
    const nlohmann::json ch = st.value("chantier", nlohmann::json(nullptr));
    ligne("## 3. Le chantier : tester avant de sortir\n");
    if (!ch.is_object()) {
        ligne("Aucun chantier ouvert.");
    } else {
        const nlohmann::json& fiche = ch["fiche"];
        ligne(std::format("Chantier ouvert sur {} ({}).\n", ch.value("depuis", std::string{}) == "pepite" ? "une pépite" : "un exemple parfait", Num(fiche.value("url", std::string{}))));
        // une idée de sa banque dans le même sujet que l'exemple, mais pas la même (la forme, pas le sujet)
        const IdeaCard* idee = nullptr;
        const std::string acc = exemples_detail::Lower(fiche.value("accroche", std::string{}));
        for (const auto& i : training.idees)
            if (acc.find(exemples_detail::Lower(i.sujet)) != std::string::npos || exemples_detail::Lower(fiche.dump()).find(exemples_detail::Lower(i.sujet)) != std::string::npos) {
                idee = &i;
                if (acc.find("sidechain") == std::string::npos || exemples_detail::Lower(i.titre).find("sidechain") == std::string::npos) break;
            }
        if (!idee && !training.idees.empty()) idee = &training.idees.front();
        const FormatSpec* spec = idee ? training.Format(idee->format) : nullptr;
        if (!spec && !training.formats.empty()) spec = &training.formats.front();
        LabChoice choice;
        const nlohmann::json recette = fiche.value("recette", nlohmann::json::object());  // copie : pas d'items() sur un temporaire
        for (const auto& [l, a] : recette.items())
            if (const LabLever* L = lab.Lever(l); L && a.is_string() && L->Arm(a.get<std::string>())) choice[l] = a.get<std::string>();
        const double target = LabTargetSeconds(choice, *spec);
        ligne(std::format("Son sujet à lui : « {} » ({}), format {}, durée visée {:.0f} s.\n", idee ? idee->titre : "?", idee ? idee->sujet : "?", spec->id, target));

        LocalBrain brain;
        LocalBrainConfig bc;
        bc.model = modele, bc.contextTokens = 4096, bc.gpuLayers = 0, bc.threads = threads;
        brain.Configure(false, threads);
        if (!brain.Load(bc)) {
            ligne("**Le cerveau local n'a pas pu se charger.**");
        } else {
            std::string system = ScriptSystem(training, *spec) + "\n\n" + ConsigneChantier(fiche);
            const std::string prompt = ScriptPrompt(idee, "", "", {}, "", {}, training.accroches, target, LabConsignes(lab, choice, true));
            nlohmann::json jugeMem = JugeMemoireVide();
            JugeMemoireComplete(jugeMem);
            const JugeContexte cxJuge;
            GenerateOptions o;
            o.maxTokens = 900, o.temperature = 0.85f, o.grammar = kScriptGrammar;
            std::vector<EssaiChantier> essais;
            std::vector<std::string> accrochesDeja;
            Script best;
            double bestEssai = -1;
            std::vector<std::string> bestProblems;
            std::string last;
            for (int attempt = 0; attempt < 3; ++attempt) {  // la même boucle que ContentStudio pour un chantier
                std::vector<ChatTurn> msgs{{"system", system}, {"user", prompt}};
                if (attempt > 0) {  // comme ContentStudio : chaque version du chantier écrite à neuf
                    msgs[1].content = prompt + "\n\n" + ChantierAEviter(bestProblems, accrochesDeja);
                    o.temperature = 0.9f;
                }
                const auto t0 = std::chrono::steady_clock::now();
                const auto out = brain.Generate(msgs, o);
                const double sec = std::chrono::duration<double>(std::chrono::steady_clock::now() - t0).count();
                if (!out) {
                    ligne(std::format("Version {} : le cerveau n'a rien rendu.", attempt + 1));
                    continue;
                }
                Script s = ParseScript(*out);
                if (s.Empty()) {
                    ligne(std::format("Version {} : illisible.", attempt + 1));
                    continue;
                }
                auto problems = CheckScript(s, *spec, target);
                const JugeAvis av = Juger(JugeDeScript(s, spec->id, idee ? idee->sujet : "", target, 0), cxJuge, jugeMem);
                const EssaiChantier ess = JugerEssai(fiche, s.accroche.empty() ? s.lignes.front().voix : s.accroche, s.lignes.back().voix, EstimateSeconds(s), av.p);
                essais.push_back(ess);
                accrochesDeja.push_back(s.accroche.empty() ? s.lignes.front().voix : s.accroche);
                for (const auto& x : ess.ecarts) problems.push_back("Recette de l'exemple : " + x);
                ligne(std::format("### Version {} ({:.0f} s de génération)\n", attempt + 1, sec));
                ligne(std::format("**{}** — accroche : « {} » (type « {} »)\n", s.titre, s.accroche, TypeAccroche(s.accroche)));
                for (const auto& l : s.lignes) ligne("> " + l.voix + (l.ecran.empty() ? "" : "  *[" + l.ecran + "]*"));
                ligne(std::format("\nDurée estimée {:.0f} s · juge {:.1f}/10 · fidélité à la recette {:.0f} % · score de test {:.2f}{}", EstimateSeconds(s), av.note,
                                  ess.fidelite * 100, ess.score, ess.trop_proche ? " · **trop proche de l'original : éliminée**" : ""));
                if (!problems.empty()) {
                    ligne("\nCe qu'il corrige à la version suivante :");
                    for (const auto& p : problems) ligne("- " + p);
                }
                ligne("");
                if (best.Empty() || ess.score > bestEssai) best = s, bestEssai = ess.score, bestProblems = problems, last = *out;
            }
            ligne("### Décision\n");
            if (const std::string l = LeconEssais(fiche, essais); !l.empty()) {
                const std::string n = arbre.Empty() ? "analyse" : ArbreNoeudPour(arbre, l, "analyse");
                const bool ok = !arbre.Empty() && ArbreApprendre(appris, &arbre, n, l, "test d'un exemple", now);
                ligne(std::format("Leçon des essais, rangée dans **{}**{} : {}\n", n, ok ? "" : " (pas gardée)", l));
            }
            const bool ligneRouge = std::any_of(bestProblems.begin(), bestProblems.end(), [](const std::string& p) { return p.rfind("Ligne rouge", 0) == 0; });
            if (bestEssai < kSeuilChantier || ligneRouge)
                ligne(std::format("**Rien ne sort** : meilleur score {:.2f} (seuil {:.2f}){}.", std::max(0.0, bestEssai), kSeuilChantier, ligneRouge ? ", ligne rouge" : ""));
            else {
                const JugeAvis av = Juger(JugeDeScript(best, spec->id, idee ? idee->sujet : "", target, 0), cxJuge, jugeMem);
                if (av.p < JugeSeuil(jugeMem))
                    ligne(std::format("Le test passe ({:.2f}), mais son juge la rejette ensuite ({:.1f}/10) : rien ne sort.", bestEssai, av.note));
                else
                    ligne(std::format("**Elle sort** : « {} », score de test {:.2f}, juge {:.1f}/10. Elle part ensuite dans le circuit habituel (atelier, tes feux verts, publication).",
                                      best.titre, bestEssai, av.note));
            }
        }
    }
    std::ofstream(argv[5]) << R;
    return 0;
}
