// Silero VAD + Smart Turn via ONNX Runtime (le code de l'appli) : probabilités sur un fichier 16 kHz float.
#include "audio/TurnModels.hpp"
#include "audio/TurnSegmenter.hpp"
#include <cstdio>
#include <cstring>
#include <fstream>
#include <iterator>
#include <windows.h>
using namespace companion;
int main(int argc, char** argv) {
    SileroVad vad;
    SmartTurn turn;
    if (!vad.Load(argv[1]) || !turn.Load(argv[2])) return 2;
    std::ifstream f(argv[3], std::ios::binary);
    std::vector<char> b((std::istreambuf_iterator<char>(f)), {});
    std::vector<float> pcm(b.size() / 4);
    std::memcpy(pcm.data(), b.data(), pcm.size() * 4);
    std::string line;
    for (size_t i = 0; i + 512 <= pcm.size(); i += 512) line += vad.Prob(std::span<const float>(pcm).subspan(i, 512)) > 0.5f ? '#' : '.';
    std::printf("silero %s\nturn %.4f\n", line.c_str(), turn.Complete(pcm));
    // Découpage complet, modèles réels, Smart Turn asynchrone.
    vad.Reset();
    TurnSegmenter seg;
    seg.SetModels([&](std::span<const float> c) { return vad.Prob(c); }, [&](std::vector<float> p) { return turn.Complete(p); });
    std::vector<float> all(pcm);
    all.insert(all.end(), 16000 * 3, 0.f);
    for (size_t i = 0; i < all.size(); i += 640) {
        if (auto r = seg.Feed(std::span<const float>(all).subspan(i, std::min<size_t>(640, all.size() - i))))
            std::printf("tour : %.2f s, fin à %.2f s (cause %c, fin de phrase %.2f)\n", r->size() / 16000.0, (i + 640) / 16000.0, seg.LastEnd(), seg.LastTurnProb());
        Sleep(0);
    }
}
