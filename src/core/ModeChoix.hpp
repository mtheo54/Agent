#pragma once
// Le mode du PC, choisi par le ResourceGovernor (logique pure, testée hors Windows : tools/sim/montagetest.cpp).
// Ordre : un jeu (ou une appli plein écran) > FL Studio > PC inactif > montage vidéo ouvert > normal.
// Montage ouvert mais toi parti : « inactif », pour qu'OMNIS puisse avancer ses vidéos (séance légère, petit cerveau).

#include <cstdint>

namespace companion {

enum class SystemMode : std::uint8_t {
    Interactive,  // utilisateur présent, aucun jeu ni DAW
    Gaming,       // jeu détecté : budget ressources minimal
    Studio,       // FL Studio (ou DAW) au premier plan / lancé
    Idle,         // inactif depuis idleThreshold
    Montage,      // Omnis Diffusion ou un logiciel de montage ouvert : OMNIS passe sur un petit cerveau, la carte est au montage
};

// Ce qui doit rester léger : en jeu et pendant le montage, OMNIS rend la carte graphique (petit cerveau, voix légère, pas d'expert).
inline bool ModeLeger(SystemMode m) noexcept { return m == SystemMode::Gaming || m == SystemMode::Montage; }

inline SystemMode ChoisirMode(bool jeu, bool daw, bool inactif, bool montage) noexcept {
    if (jeu) return SystemMode::Gaming;
    if (daw) return SystemMode::Studio;
    if (inactif) return SystemMode::Idle;
    if (montage) return SystemMode::Montage;
    return SystemMode::Interactive;
}

}  // namespace companion
