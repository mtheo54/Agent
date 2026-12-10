// Mode montage : le choix du mode du PC (core/ModeChoix.hpp) et le petit cerveau choisi (ModelPlanner::MontageBrain).
// g++ -std=c++20 -I src tools/sim/montagetest.cpp src/core/ModelPlanner.cpp -o montagetest && ./montagetest
#include "core/ModeChoix.hpp"
#include "core/ModelPlanner.hpp"

#include <algorithm>
#include <cstdio>
#include <string>

using namespace companion;
static int fails = 0;
static void check(bool c, const char* m) { std::printf("%s %s\n", c ? "ok   " : "ÉCHEC", m); if (!c) ++fails; }

int main() {
    check(ChoisirMode(false, false, false, true) == SystemMode::Montage, "Omnis Diffusion ouvert, toi au PC : mode montage");
    check(ChoisirMode(true, false, false, true) == SystemMode::Gaming, "un jeu passe avant le montage");
    check(ChoisirMode(false, true, false, true) == SystemMode::Studio, "FL Studio passe avant le montage");
    check(ChoisirMode(false, false, true, true) == SystemMode::Idle, "montage ouvert mais toi parti : inactif (OMNIS peut avancer ses vidéos)");
    check(ChoisirMode(false, false, false, false) == SystemMode::Interactive, "rien d'ouvert : normal");
    check(ModeLeger(SystemMode::Montage) && ModeLeger(SystemMode::Gaming) && !ModeLeger(SystemMode::Interactive) && !ModeLeger(SystemMode::Idle),
          "jeu et montage : carte rendue (petit cerveau, voix légère, pas d'expert)");
    const auto* b2 = ModelPlanner::MontageBrain("2b");
    check(std::string(b2->file) == "Qwen3.5-2B-Q4_K_M.gguf" && b2->vramNeedGiB < 2.0, "cerveau du montage par défaut : Qwen3.5 2B (moins de 2 Go)");
    check(std::string(ModelPlanner::MontageBrain("0.8b")->file).find("0.8B") != std::string::npos &&
              std::string(ModelPlanner::MontageBrain("4b")->file).find("4B") != std::string::npos &&
              ModelPlanner::MontageBrain("n'importe quoi") == b2,
          "tailles 0.8b / 2b / 4b, 2b si le réglage est illisible");
    HardwareInfo hw;
    hw.vramGiB = 16; hw.ramGiB = 32; hw.gpuName = "test";
    const auto req = ModelPlanner::Required(hw, true);
    check(std::ranges::any_of(req, [&](const Download& d) { return d.file == b2->file; }), "le 2B fait partie des modèles téléchargés");
    std::printf(fails ? "montage : %d échec(s)\n" : "montage : tout est bon\n", fails);
    return fails ? 1 : 0;
}
