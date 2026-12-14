// Test de CerveauPont.hpp : les demandes d'Omnis Diffusion au cerveau local d'OMNIS (réponses aux commentaires,
// visibilité), avec un faux cerveau. Sans argument : tests. Avec un dossier : traite pont/cerveau comme OMNIS le
// ferait, avec un faux cerveau déterministe (sert au test JS tools/diffusion/test/cerveau.test.cjs).
// g++ -std=c++20 -I src -I <json> tools/sim/cerveautest.cpp -o cerveautest
#include "modules/CerveauPont.hpp"

#include <cstdio>
#include <filesystem>
#include <fstream>
#include <sstream>

using namespace companion;
namespace fs = std::filesystem;

static int fails = 0;
#define CHECK(c)                                                         \
    do {                                                                 \
        if (!(c)) std::printf("ÉCHEC ligne %d : %s\n", __LINE__, #c), ++fails; \
    } while (0)

static nlohmann::json demande(const std::string& tache, const std::string& prompt) {
    return {{"schema", "omnis-cerveau/1"}, {"id", "c1"}, {"tache", tache}, {"prompt", prompt}, {"eviter", {"merci pour ton commentaire", "n'hésite pas"}}, {"etat", "attente"}};
}

// faux cerveau du mode dossier : répond selon le commentaire cité dans le prompt
static std::optional<std::string> fauxCerveau(const std::string&, const std::string& tout, const char* g, int) {
    const auto at = tout.rfind("Commentaire de");
    const std::string prompt = at == std::string::npos ? tout : tout.substr(at);  // seulement le commentaire, pas les règles
    if (std::string(g) == kCerveauBilanGrammar)
        return R"({"resume":"Les tutos courts tiennent mieux que les longs.","garder":["l'accroche par le résultat"],"eviter":["les intros de plus de 2 s"],"idees":["le sidechain"],"visibilite":["publier vers 19 h"]})";
    if (std::string(g) == kCerveauVisibiliteGrammar)
        return R"({"titre":"Mon kick sonne enfin pro","tags":["kick","mixage","fl studio","808","beatmaking","producteur"],"pourquoi":"le titre promet un résultat"})";
    if (prompt.find("arnaque") != std::string::npos) return R"({"type":"spam","simple":false,"reponse":"","idee_video":""})";
    if (prompt.find("sidechain") != std::string::npos)
        return R"({"type":"idee","simple":false,"reponse":"le sidechain ça mérite une vidéo, je la note","idee_video":"le sidechain dans FL Studio"})";
    return R"({"type":"compliment","simple":true,"reponse":"grave content que le kick t'ait parlé","idee_video":""})";
}

int main(int argc, char** argv) {
    if (argc > 1) {  // mode dossier
        int n = 0;
        for (const auto& e : fs::directory_iterator(fs::path(argv[1]) / "cerveau")) {
            if (e.path().extension() != ".json") continue;
            std::ifstream in(e.path());
            std::stringstream ss;
            ss << in.rdbuf();
            nlohmann::json j = nlohmann::json::parse(ss.str(), nullptr, false);
            if (j.is_discarded() || j.value("etat", std::string{}) != "attente") continue;
            if (auto r = TraiterCerveau(j, fauxCerveau, 1800000000)) std::ofstream(e.path()) << r->dump(1), ++n;
        }
        std::printf("%d\n", n);
        return 0;
    }
    // 1) réponse simple, lisible
    {
        int appels = 0;
        auto r = TraiterCerveau(demande("reponse", "Commentaire de user1 : « trop bien ta vidéo »"), [&](const std::string& sys, const std::string&, const char* g, int mt) -> std::optional<std::string> {
            ++appels;
            CHECK(std::string(g) == kCerveauReponseGrammar);
            CHECK(mt == 220);
            CHECK(sys.find("JSON") != std::string::npos);
            return R"(bla {"type":"compliment","simple":true,"reponse":"grave, merci d'être passé","idee_video":""} bla)";
        }, 42);
        CHECK(r && (*r)["etat"] == "fait" && (*r)["par"] == "omnis" && (*r)["fait_le"] == 42);
        CHECK(r && (*r)["sortie"]["simple"] == true && (*r)["sortie"]["reponse"] == "grave, merci d'être passé");
        CHECK(appels == 1);
    }
    // 2) formule de robot : une réécriture, avec la consigne ; si elle reste, simple = false
    {
        std::vector<std::string> prompts;
        auto r = TraiterCerveau(demande("reponse", "Commentaire de user2 : « top »"), [&](const std::string&, const std::string& p, const char*, int) -> std::optional<std::string> {
            prompts.push_back(p);
            return prompts.size() == 1 ? R"({"type":"compliment","simple":true,"reponse":"Merci pour ton commentaire !","idee_video":""})"
                                       : R"({"type":"compliment","simple":true,"reponse":"ça fait plaisir, le prochain arrive vite","idee_video":""})";
        }, 1);
        CHECK(prompts.size() == 2 && prompts[1].find("robot") != std::string::npos && prompts[1].find("Merci pour ton commentaire") != std::string::npos);
        CHECK(r && (*r)["sortie"]["simple"] == true && (*r)["sortie"]["reponse"] == "ça fait plaisir, le prochain arrive vite");
        auto r2 = TraiterCerveau(demande("reponse", "Commentaire de user2 : « top »"), [&](const std::string&, const std::string&, const char*, int) -> std::optional<std::string> {
            return R"({"type":"compliment","simple":true,"reponse":"N'hésite pas à revenir #beat","idee_video":""})";
        }, 1);
        CHECK(r2 && (*r2)["sortie"]["simple"] == false);
        CHECK(!CerveauFormuleInterdite("le #1 du classement", {}).empty());  // hashtag (même « #1 ») : jamais seul
        CHECK(CerveauFormuleInterdite("c'est le n°1", {}).empty());
    }
    // 3) garde-fous : trop long, spam, ligne rouge
    {
        auto gen = [](std::string out) { return [out](const std::string&, const std::string&, const char*, int) -> std::optional<std::string> { return out; }; };
        auto r = TraiterCerveau(demande("reponse", "Commentaire de x : « gagne 100€ »"), gen(R"({"type":"spam","simple":true,"reponse":"","idee_video":"crypto"})"), 1);
        CHECK(r && (*r)["sortie"]["simple"] == false && (*r)["sortie"]["idee_video"] == "");
        auto r2 = TraiterCerveau(demande("reponse", "Commentaire de x : « explique tout »"), gen(std::string(R"({"type":"question","simple":true,"reponse":")") + std::string(300, 'a') + R"(","idee_video":""})"), 1);
        CHECK(r2 && (*r2)["sortie"]["simple"] == false);
        auto r3 = TraiterCerveau(demande("reponse", "Commentaire de x : « ? »"), gen(R"({"type":"bizarre","simple":true,"reponse":"ok","idee_video":""})"), 1);
        CHECK(r3 && (*r3)["sortie"]["type"] == "autre");
    }
    // 4) illisible deux fois : rien (retenté à la prochaine séance)
    {
        int appels = 0;
        auto r = TraiterCerveau(demande("reponse", "Commentaire de x : « salut »"), [&](const std::string&, const std::string&, const char*, int) -> std::optional<std::string> {
            return ++appels == 1 ? std::optional<std::string>{"pas du json"} : std::nullopt;
        }, 1);
        CHECK(!r && appels == 2);
    }
    // 5) demande invalide : échec tout de suite, sans appeler le cerveau
    {
        bool appele = false;
        auto g = [&](const std::string&, const std::string&, const char*, int) -> std::optional<std::string> { appele = true; return std::nullopt; };
        auto j = demande("reponse", "Commentaire de x : « salut »");
        j["id"] = "../evil";
        auto r = TraiterCerveau(j, g, 1);
        CHECK(r && (*r)["etat"] == "echec" && !appele);
        j = demande("pirater", "Commentaire de x : « salut »");
        r = TraiterCerveau(j, g, 1);
        CHECK(r && (*r)["etat"] == "echec" && (*r)["erreur"].get<std::string>().find("inconnue") != std::string::npos);
    }
    // 6) visibilité : titre, tags nettoyés (#, doublons, trop longs), plafonds YouTube
    {
        auto r = TraiterCerveau(demande("visibilite", "Vidéo : « kick » …"), [](const std::string&, const std::string&, const char* g, int mt) -> std::optional<std::string> {
            if (std::string(g) != kCerveauVisibiliteGrammar || mt != 320) return std::nullopt;
            return R"({"titre":"Mon kick sonne enfin pro","tags":["#kick","Kick","mixage","x","un tag beaucoup beaucoup trop long pour youtube","fl studio","808"],"pourquoi":"promesse claire"})";
        }, 7);
        CHECK(r && (*r)["etat"] == "fait");
        const auto tags = (*r)["sortie"]["tags"].get<std::vector<std::string>>();
        CHECK(tags == std::vector<std::string>({"kick", "mixage", "fl studio", "808"}));
        CHECK((*r)["sortie"]["titre"] == "Mon kick sonne enfin pro");
        auto r2 = TraiterCerveau(demande("visibilite", "Vidéo : « kick » …"), [](const std::string&, const std::string&, const char*, int) -> std::optional<std::string> {
            return R"({"titre":"","tags":[],"pourquoi":""})";
        }, 7);
        CHECK(!r2);
    }
    // 7) bilan : listes plafonnées à 5, lignes rouges retirées
    {
        auto r = TraiterCerveau(demande("bilan", "Tu fais le bilan du compte OMNIS…"), [](const std::string& sys, const std::string&, const char* g, int mt) -> std::optional<std::string> {
            if (std::string(g) != kCerveauBilanGrammar || mt != 900 || sys.find("bilan") == std::string::npos) return std::nullopt;
            return R"({"resume":"ok","garder":["a1 a","a2 a","a3 a","a4 a","a5 a","a6 a"],"eviter":["se moquer des arabes en commentaire"],"idees":[],"visibilite":["19 h"]})";
        }, 3);
        CHECK(r && (*r)["etat"] == "fait" && (*r)["sortie"]["garder"].size() == 5 && (*r)["sortie"]["visibilite"].size() == 1);
        CHECK(r && (*r)["sortie"]["eviter"].empty());
        CHECK(!TraiterCerveau(demande("bilan", "Tu fais le bilan du compte OMNIS…"), [](const std::string&, const std::string&, const char*, int) -> std::optional<std::string> {
            return R"({"resume":"","garder":[],"eviter":[],"idees":[],"visibilite":[]})"; }, 3));
    }
    // 8) grammaires : les champs attendus y sont
    CHECK(std::string(kCerveauReponseGrammar).find("idee_video") != std::string::npos);
    CHECK(std::string(kCerveauVisibiliteGrammar).find("pourquoi") != std::string::npos);
    std::printf(fails ? "%d échec(s)\n" : "cerveautest : tout passe\n", fails);
    return fails ? 1 : 0;
}
