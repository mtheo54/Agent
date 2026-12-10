// Atelier OMNIS ↔ Claude, veille TikTok et mesure à 12 h / 3 jours : logique pure.
// Usage : ateliertest dossier_temporaire
#include "modules/Atelier.hpp"

#include <cstdio>
#include <filesystem>
#include <fstream>

using namespace companion;
namespace fs = std::filesystem;

static int fails = 0;
#define CHECK(c)                                                \
    do {                                                        \
        if (!(c)) {                                             \
            std::printf("ÉCHEC ligne %d : %s\n", __LINE__, #c); \
            ++fails;                                            \
        }                                                       \
    } while (0)

static nlohmann::json Prop() {
    return nlohmann::json::parse(R"({"schema":"omnis-pont/1","id":"p1","version":1,"format":"tuto-logiciel","sujet":"fl studio",
      "titre":"Le raccourci caché","accroche":"Tu perds dix minutes par jour.",
      "lignes":[{"voix":"Tu perds dix minutes par jour.","ecran":"10 MIN PERDUES","t0":0,"t1":1.6},
                {"voix":"Ctrl B duplique ta sélection.","ecran":"CTRL B","t0":1.9,"t1":3.4},
                {"voix":"Bon, voilà quoi.","ecran":"","t0":3.7,"t1":4.5},
                {"voix":"Abonne-toi pour la suite.","ecran":"LA SUITE","t0":4.8,"t1":6.2}],
      "legende":"fl studio","hashtags":["#flstudio"],"audio":"p1.wav","voix":"omnis"})");
}

static std::string Tour(const std::string& etape, const std::string& points) {
    return R"({"schema":"omnis-pont/1","id":"p1","etat":"omnis","etape":")" + etape + R"(","version":1,"tours":[{"tour":1,"version":1,"etape":")" +
           etape + R"(","claude":{"notes":{"sujet":8,"accroche":6,"script":5},"avis":"Ligne 2 molle.","points":)" + points + "}}]}";
}

int main(int argc, char** argv) {
    if (argc < 2) return 2;
    const fs::path tmp = argv[1];
    fs::create_directories(tmp);

    // --- lecture d'un tour de Claude
    const std::string pts = R"([
      {"cible":"voix","ligne":1,"quoi":"phrase plate","avant":"Ctrl B duplique ta sélection.","apres":"Ctrl B, et ta sélection se clone.","pourquoi":"plus vivant","gravite":2},
      {"cible":"couper","ligne":2,"quoi":"ligne vide","pourquoi":"elle ne dit rien","gravite":3},
      {"cible":"ecran","ligne":0,"quoi":"texte trop long","apres":"-10 MIN","pourquoi":"lisible en 1 s","gravite":1},
      {"cible":"hashtags","quoi":"trop peu","apres":"#FLStudio #beatmaking, #astuce","pourquoi":"ciblage","gravite":1},
      {"cible":"style","cle":"coupe","quoi":"plans trop longs","apres":"1.6","pourquoi":"rythme","gravite":2},
      {"cible":"legende","quoi":"légende sans question","apres":"Tu connaissais Ctrl B ?","pourquoi":"commentaires","gravite":1}])";
    const Atelier a = ParseAtelier(Tour("script", pts));
    CHECK(a.id == "p1" && a.etat == "omnis" && a.Dernier() && a.Dernier()->points.size() == 6);
    CHECK(a.Dernier()->points[1].gravite == 3 && a.Dernier()->notes.at("script") == 5);
    CHECK(ParseAtelier("{\"schema\":\"autre\"}").id.empty());

    // --- grammaire : un avis par point, exactement
    const std::string g = AtelierGrammar(3);
    CHECK(g.find("item ws \",\" ws item ws \",\" ws item ws \"]\"") != std::string::npos);
    CHECK(AtelierGrammar(0).find("\"[\" ws \"]\"") != std::string::npos);

    // --- réponse : « valide » n'est vrai que si tout est accepté et rien ne gêne
    {
        auto r = ParseAtelierReponse(R"({"avis":[{"accord":true,"pourquoi":"oui"},{"accord":false,"pourquoi":"non"}],"objections":"","valide":true})", 2);
        CHECK(r.lu && r.avis.size() == 2 && !r.valide);
        r = ParseAtelierReponse(R"({"avis":[{"accord":true,"pourquoi":"oui"}],"objections":"la fin est molle","valide":true})", 1);
        CHECK(r.lu && !r.valide);
        r = ParseAtelierReponse(R"({"avis":[{"accord":true,"pourquoi":"oui"}],"objections":"","valide":true})", 2);
        CHECK(r.avis.size() == 2 && !r.avis[1].accord && !r.valide);  // un point sans avis n'est pas accepté
        CHECK(!ParseAtelierReponse("n'importe quoi", 1).lu);
    }

    // --- application : tout accepté
    {
        nlohmann::json p = Prop();
        auto r = ParseAtelierReponse(R"({"avis":[{"accord":true,"pourquoi":""},{"accord":true,"pourquoi":""},{"accord":true,"pourquoi":""},
            {"accord":true,"pourquoi":""},{"accord":true,"pourquoi":""},{"accord":true,"pourquoi":""}],"objections":"","valide":true})", 6);
        bool mots = false;
        const auto faits = AppliquerAtelier(p, *a.Dernier(), r, false, mots);
        CHECK(faits.size() == 6 && mots && r.valide);
        CHECK(p["version"] == 2);
        CHECK(p["lignes"].size() == 3);  // la ligne 2 est coupée
        CHECK(p["lignes"][1]["voix"] == "Ctrl B, et ta sélection se clone.");
        CHECK(p["lignes"][2]["t0"] == 4.8);  // une coupe garde les temps des autres prises
        CHECK(p["lignes"][0]["ecran"] == "-10 MIN");
        CHECK(p["hashtags"] == nlohmann::json({"#flstudio", "#beatmaking", "#astuce"}));
        CHECK(p["montage"]["coupe"] == 1.6);
        CHECK(p["legende"] == "Tu connaissais Ctrl B ?");
        // et ce que je lis pour répondre mentionne tout ça
        const std::string pr = AtelierPrompt(Prop(), *a.Dernier(), "la fin est molle", false, {});
        CHECK(pr.find("Point 1 [couper ligne 2, bloquant]") != std::string::npos);
        CHECK(pr.find("montage (coupe)") != std::string::npos && pr.find("la fin est molle") != std::string::npos);
    }

    // --- application : voix impossible à refaire -> les mots dits ne changent pas, une coupe reste possible
    {
        nlohmann::json p = Prop();
        auto r = ParseAtelierReponse(R"({"avis":[{"accord":true,"pourquoi":""},{"accord":true,"pourquoi":""},{"accord":false,"pourquoi":"je garde"},
            {"accord":false,"pourquoi":""},{"accord":false,"pourquoi":""},{"accord":false,"pourquoi":""}],"objections":"","valide":false})", 6);
        bool mots = true;
        const auto faits = AppliquerAtelier(p, *a.Dernier(), r, true, mots);
        CHECK(faits.size() == 1 && !mots && faits[0].cible == "couper");
        CHECK(!r.avis[0].accord && r.avis[0].pourquoi.find("voix") != std::string::npos);
        CHECK(p["lignes"].size() == 3 && p["lignes"][0]["ecran"] == "10 MIN PERDUES");
    }

    // --- garde-fous : ligne rouge refusée même acceptée ; presque tout couper refusé ; accroche = ligne 0
    {
        const Atelier b = ParseAtelier(Tour("montage", R"([
          {"cible":"voix","ligne":3,"quoi":"plus méchant","apres":"Abonne-toi, gros lard.","pourquoi":"ça fait réagir"},
          {"cible":"couper","ligne":0},{"cible":"couper","ligne":1},{"cible":"couper","ligne":2},
          {"cible":"accroche","quoi":"accroche plus forte","apres":"Arrête de copier-coller à la main."},
          {"cible":"style","cle":"volume","apres":"3"}])"));
        nlohmann::json p = Prop();
        auto r = ParseAtelierReponse(R"({"avis":[{"accord":true,"pourquoi":""},{"accord":true,"pourquoi":""},{"accord":true,"pourquoi":""},
            {"accord":true,"pourquoi":""},{"accord":true,"pourquoi":""},{"accord":true,"pourquoi":""}],"objections":"","valide":true})", 6);
        bool mots = false;
        const auto faits = AppliquerAtelier(p, *b.Dernier(), r, false, mots);
        CHECK(!r.avis[0].accord && r.avis[0].pourquoi.find("ligne rouge") != std::string::npos);
        CHECK(!r.avis[1].accord && p["lignes"].size() == 4);
        CHECK(r.avis[4].accord && p["accroche"] == "Arrête de copier-coller à la main." && p["lignes"][0]["voix"] == "Arrête de copier-coller à la main." && mots);
        CHECK(!r.avis[5].accord);  // réglage inconnu
        CHECK(faits.size() == 1 && !r.valide);
    }

    // --- vérification finale : aucun point, la version ne bouge pas
    {
        const Atelier f = ParseAtelier(Tour("final", "[]"));
        nlohmann::json p = Prop();
        auto r = ParseAtelierReponse(R"({"avis":[],"objections":"","valide":true})", 0);
        bool mots = false;
        CHECK(AppliquerAtelier(p, *f.Dernier(), r, false, mots).empty() && r.valide && p["version"] == 1);
        CHECK(AtelierPrompt(p, *f.Dernier(), "", false, {}).find("dernière vérification") != std::string::npos);
    }

    // --- planche PPM
    {
        const fs::path ppm = tmp / "planche.ppm";
        {
            std::ofstream o(ppm, std::ios::binary);
            o << "P6\n# planche\n4 2\n255\n";
            for (int i = 0; i < 8; ++i) o.put(static_cast<char>(i * 30)).put(static_cast<char>(200)).put(static_cast<char>(7));
        }
        std::vector<unsigned char> rgb;
        int w = 0, h = 0;
        CHECK(ReadPpm(ppm, rgb, w, h) && w == 4 && h == 2 && rgb.size() == 24 && rgb[3] == 30 && rgb[4] == 200);
        CHECK(!ReadPpm(tmp / "absent.ppm", rgb, w, h));
    }

    // --- veille : leçons, sujets et accroches filtrés
    {
        const VeilleResume v = ParseVeille(R"({"videos":120,"mesurees":80,"lecons":["Les vidéos qui marchent coupent 9 fois par 10 s.","Ta mère en string"],
            "sujets_chauds":["fl studio 2025","clash ta race"],"accroches":[{"texte":"Personne ne connaît ce bouton.","perf":3.1},{"texte":"court"}]})");
        CHECK(v.videos == 120 && v.lecons.size() == 1 && v.sujetsChauds.size() == 1 && v.accroches.size() == 1);
        CHECK(ParseVeille("pas du json").Empty());
        TikTokTraining t;
        t.idees.push_back({"i1", "tuto-logiciel", "FL Studio", "", "", "", {}, {}});
        t.idees.push_back({"i2", "tuto-logiciel", "fl studio", "", "", "", {}, {}});
        const std::string q = VeilleRequetes(t, {"Valorant patch"});
        CHECK(q.find("valorant patch\n") != std::string::npos && q.find("fl studio\n") != std::string::npos);
        CHECK(q.find("fl studio\n") == q.rfind("fl studio\n"));  // pas de doublon
    }

    // --- étape « images » : un prompt accepté rejoint « visuels » (un par ligne), un refusé n'y va pas
    {
        nlohmann::json prop = Prop();
        const Atelier a = ParseAtelier(Tour("images", R"([
            {"cible":"image","cle":"","ligne":1,"quoi":"OMNIS appuie sur Ctrl B","avant":"","apres":"A small chrome robot pressing two glowing keys, vertical 9:16, no text","pourquoi":"montre le geste","gravite":2},
            {"cible":"image","cle":"","ligne":2,"quoi":"un décor","avant":"","apres":"A generic city skyline at night, vertical 9:16","pourquoi":"ambiance","gravite":2},
            {"cible":"image","cle":"","ligne":9,"quoi":"hors script","avant":"","apres":"Something long enough to pass","pourquoi":"?","gravite":2}])"));
        CHECK(a.Dernier() && a.Dernier()->points.size() == 3);
        const std::string q = AtelierPrompt(prop, *a.Dernier(), "", false, "");
        CHECK(q.find("Nano Banana") != std::string::npos && q.find("[image ligne 1]") != std::string::npos);
        AtelierReponse r = ParseAtelierReponse(R"({"avis":[{"accord":true,"pourquoi":"oui"},{"accord":false,"pourquoi":"générique"},{"accord":true,"pourquoi":"oui"}],"objections":"","valide":true})", 3);
        bool mots = true;
        const auto faits = AppliquerAtelier(prop, *a.Dernier(), r, false, mots);
        CHECK(faits.size() == 1 && !mots && prop["version"] == 2);
        CHECK(prop["visuels"].size() == 1 && prop["visuels"][0]["ligne"] == 1 && prop["visuels"][0]["prompt"].get<std::string>().starts_with("A small chrome"));
        CHECK(!r.avis[2].accord && r.avis[2].pourquoi == "ligne introuvable");  // ligne 9 n'existe pas
        CHECK(prop["lignes"].size() == 4);  // rien d'autre ne bouge
        // Un prompt réécrit pour la même ligne remplace l'ancien.
        const Atelier b = ParseAtelier(Tour("images", R"([{"cible":"image","cle":"","ligne":1,"quoi":"mieux","avant":"","apres":"A chrome robot, close-up on glowing Ctrl and B keys, 9:16","pourquoi":"plus net","gravite":2}])"));
        AtelierReponse r2 = ParseAtelierReponse(R"({"avis":[{"accord":true,"pourquoi":"oui"}],"objections":"","valide":true})", 1);
        AppliquerAtelier(prop, *b.Dernier(), r2, false, mots);
        CHECK(prop["visuels"].size() == 1 && prop["visuels"][0]["quoi"] == "mieux");
        // Ma réponse rend la main à Claude, l'étape reste « images ».
        nlohmann::json aj = nlohmann::json::parse(Tour("images", "[]"));
        AtelierConclure(aj, *b.Dernier(), r2, 3, false, 1);
        CHECK(aj["etat"] == "claude" && aj["etape"] == "images");
        // Un clip Veo accepté va aussi dans « visuels », marqué « video » ; l'image de la ligne 1 reste.
        const Atelier c = ParseAtelier(Tour("images", R"([{"cible":"video","cle":"","ligne":3,"quoi":"OMNIS se retourne","avant":"","apres":"A small chrome AI turns toward the camera, eyes light up cyan, slow push-in, vertical 9:16, no text","pourquoi":"la chute","gravite":2}])"));
        const std::string qc = AtelierPrompt(prop, *c.Dernier(), "", false, "");
        CHECK(qc.find("fait par Gemini") != std::string::npos && qc.find("[video ligne 3]") != std::string::npos);
        AtelierReponse r3 = ParseAtelierReponse(R"({"avis":[{"accord":true,"pourquoi":"le mouvement sert la chute"}],"objections":"","valide":true})", 1);
        AppliquerAtelier(prop, *c.Dernier(), r3, false, mots);
        CHECK(prop["visuels"].size() == 2 && prop["visuels"][1]["type"] == "video" && prop["visuels"][1]["ligne"] == 3 && prop["visuels"][0]["type"] == "image");
        CHECK(!mots);
    }

    // --- mesure : 3 jours d'abord, sinon les 12 premières heures projetées avec le ratio de la chaîne
    {
        std::vector<Feedback> fb(5);
        for (int i = 0; i < 3; ++i) fb[i].vues12h = 1000, fb[i].vues3j = 4000 + i * 1000, fb[i].vues = 9;  // ratios 4, 5, 6
        fb[3].vues12h = 200, fb[3].vues = 250;
        fb[4].vues = 77;
        CHECK(RatioTroisJours(fb) == 5.0);
        MesureFinale(fb);
        CHECK(fb[0].vues == 4000 && fb[0].mesure == "3j");
        CHECK(fb[3].vues == 1000 && fb[3].mesure == "12h");
        CHECK(fb[4].vues == 77 && fb[4].mesure.empty());
        std::vector<Feedback> peu(1);
        peu[0].vues12h = 100;
        CHECK(RatioTroisJours(peu) == 2.5);
        const Feedback f = ParseFeedback(R"({"schema":"omnis-pont/1","id":"x","stats":{"vues":50},"stats12h":{"vues":40},"stats3j":{"vues":300}})");
        CHECK(f.vues12h == 40 && f.vues3j == 300);
        Feedback g;
        g.publie = true, g.vues = 1000, g.vues12h = 400, g.mesure = "12h";
        CHECK(FeedbackFiche(g).find("attendues à 3 jours") != std::string::npos);
    }

    std::printf(fails ? "atelier : %d ÉCHEC(S)\n" : "atelier : tout est bon\n", fails);
    return fails ? 1 : 0;
}
