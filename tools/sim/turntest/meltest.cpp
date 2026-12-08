// Compare WhisperMel à la référence Python : lit pcm.f32 (16 kHz), écrit mel.f32 ([80][800]).
#include "audio/WhisperMel.hpp"
#include <chrono>
#include <cstring>
#include <cstdio>
#include <fstream>
#include <iterator>
int main(int argc, char** argv) {
    std::ifstream f(argv[1], std::ios::binary);
    std::vector<char> b((std::istreambuf_iterator<char>(f)), {});
    std::vector<float> pcm(b.size() / 4);
    std::memcpy(pcm.data(), b.data(), pcm.size() * 4);
    companion::WhisperMel mel;
    const auto t0 = std::chrono::steady_clock::now();
    auto out = mel.Compute(pcm);
    std::printf("%.1f ms\n", std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t0).count());
    std::ofstream(argv[2], std::ios::binary).write(reinterpret_cast<const char*>(out.data()), out.size() * 4);
}
