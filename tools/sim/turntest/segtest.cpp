// Découpage des tours de parole : pause d'hésitation gardée, fin de phrase rapide, coupure de secours.
#include "audio/TurnSegmenter.hpp"
#include <cmath>
#include <cstdio>
using namespace companion;
static std::vector<float> Tone(double s) {
    std::vector<float> v(static_cast<size_t>(s * 16000));
    for (size_t i = 0; i < v.size(); ++i) v[i] = 0.1f * std::sin(i * 0.07);
    return v;
}
static std::vector<float> Sil(double s) { return std::vector<float>(static_cast<size_t>(s * 16000), 0.f); }
int fails = 0;
static void Run(const char* name, TurnSegmenter::TurnFn turn, double speechEnd, double expectEnd, char why) {
    TurnSegmenter seg;
    seg.SetAsync(false);
    seg.SetModels({}, turn);
    std::vector<float> audio;
    for (auto part : {Sil(0.5), Tone(1.0), Sil(0.45), Tone(1.0), Sil(3.0)}) audio.insert(audio.end(), part.begin(), part.end());
    double endAt = -1;
    size_t len = 0;
    for (size_t i = 0; i < audio.size(); i += 640) {  // paquets de 40 ms comme WASAPI
        auto r = seg.Feed(std::span<const float>(audio).subspan(i, std::min<size_t>(640, audio.size() - i)));
        if (r && endAt < 0) { endAt = (i + 640) / 16000.0; len = r->size(); }
    }
    // Le segment va du début de la parole (moins ~300 ms gardées avant) à la fin de la parole + 300 ms au plus.
    const double dur = len / 16000.0, speech = speechEnd - 0.5;
    const bool ok = std::abs(endAt - expectEnd) < 0.1 && dur >= speech && dur <= speech + 0.7 && seg.LastEnd() == why;
    fails += !ok;
    std::printf("%s %-28s fin %.2f s (attendu %.2f), segment %.2f s, cause %c\n", ok ? "OK  " : "FAIL", name, endAt, expectEnd, dur, seg.LastEnd());
}
int main() {
    // Sans Smart Turn : coupé à la 1re pause de 450 ms ? Non (< 700 ms) -> fin 700 ms après la 2e phrase.
    Run("repli énergie", {}, 2.95, 2.95 + 0.7, 'S');
    // Smart Turn : 1re pause « pas finie », 2e « finie » -> fin ~256 ms après la 2e phrase.
    int calls = 0;
    Run("smart turn", [&](std::vector<float> s) { ++calls; return s.size() > 16000 * 2.2 ? 0.9f : 0.1f; }, 2.95, 2.95 + 0.26, 'T');
    // Toujours « pas finie » : coupure de secours après 2 s de pause.
    Run("jamais finie", [](std::vector<float>) { return 0.1f; }, 2.95, 2.95 + 2.0, 'P');
    // Finie dès la 1re pause : réponse rapide, la 2e phrase sera un autre tour.
    Run("finie tout de suite", [](std::vector<float>) { return 0.9f; }, 1.5, 1.5 + 0.26, 'T');
    std::printf("%s\n", fails ? "ÉCHECS" : "tout bon");
    return fails;
}
