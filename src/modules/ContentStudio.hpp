#pragma once
// ContentStudio : OMNIS prépare ses propres vidéos TikTok pendant son auto-entraînement (PC inactif, processus isolé,
// tué dès que tu touches au PC). La logique pure (choix, contrôle, format du pont) est dans ContentPlan.hpp.
//
// Une séance :
//   1. il lit les RETOURS d'Omnis Diffusion (pont/retours) : ce que Claude a corrigé, ce qui a été refusé et pourquoi,
//      puis les vrais chiffres des vidéos publiées. Tout devient des leçons (mémoire) et des poids par format ;
//   2. il étudie l'accroche d'une vidéo courte publique d'un autre créateur (TikTok, Shorts) : il n'en garde que la
//      FORME de la première phrase, réécrite avec des trous, et pourquoi elle marche (rien de la vidéo n'est gardé) ;
//   3. il choisit quoi faire : ce que tu lui as demandé (« fais un TikTok sur… »), sinon une idée de sa banque, tirée
//      selon ce qui marche sur SA chaîne ;
//   4. il vérifie les faits sur le web (lecture seule) quand l'idée dépend d'un patch ou d'une version de logiciel ;
//   5. il écrit le script sous grammaire, le contrôle (accroche, durée, texte à l'écran, lignes rouges, formules de
//      robot) et le réécrit jusqu'à trois fois ;
//   6. il enregistre la voix-off : la sienne, ou la tienne (« prends ma voix », avec ton accord, contentVoice) ;
//   7. il dépose la proposition dans pont/propositions : Omnis Diffusion la relit, la corrige, la monte et la publie.
//
// Limites : 2 propositions par jour par défaut (contentPerDay), et pas plus de 4 en attente de relecture.

#include "core/Config.hpp"

#include <filesystem>
#include <stop_token>
#include <string>

namespace companion {

class HttpClient;
class LocalBrain;
class MemoryDB;
class VideoStudy;
class WebSurf;

struct ContentSessionContext {
    const CompanionConfig& cfg;
    LocalBrain& brain;
    MemoryDB& db;
    WebSurf& surf;
    int& pagesLeft;              // budget de pages partagé avec le reste de la séance
    VideoStudy* videos = nullptr;  // étude d'accroches (nullptr = pas d'outil vidéo)
    std::filesystem::path dataDir, assetsDir;
    bool useGpu = false;
};

// Dossier du pont : contentBridge, sinon Vidéos\Omnis Diffusion\OMNIS (le même que celui d'Omnis Diffusion).
std::filesystem::path ContentBridgeDir(const CompanionConfig& cfg);

// « Fais un TikTok sur … » : le sujet passe avant la banque d'idées à la prochaine séance. Faux si vide ou refusé.
bool QueueContentTopic(const std::filesystem::path& dataDir, const std::string& topic);

// Résumé des retours, pour « tes TikTok ça donne quoi ? » : propositions, corrections, meilleures vidéos.
std::string ContentStatus(const CompanionConfig& cfg);

// Une ligne pour le lanceur : « 3 proposées · 1 à l'atelier · 2 publiées ». Vide si le studio est coupé.
std::string ContentResume(const CompanionConfig& cfg);

// Claude attend ma réponse sur au moins une vidéo (pont/atelier/*.json à l'état « omnis ») : lecture des fichiers seulement.
bool ContentAtelierEnAttente(const CompanionConfig& cfg);

// La séance (étapes ci-dessus). Rapport court pour l'utilisateur, vide si rien de neuf.
std::string RunContentSession(ContentSessionContext& ctx, std::stop_token stop = {});

}  // namespace companion
