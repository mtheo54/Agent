#pragma once
// WhisperMel : spectrogramme log-mel « façon Whisper » (80 bandes, fenêtre de 25 ms, pas de 10 ms), l'entrée de
// Smart Turn v3. Même calcul que WhisperFeatureExtractor de Hugging Face (fenêtre de Hann périodique, padding miroir,
// bandes mel Slaney normalisées, log10, plancher à max − 8, puis (x + 4) / 4), vérifié contre la version de référence
// en Python (tools/sim/turntest). Logique pure, sans dépendance.

#include <algorithm>
#include <cmath>
#include <cstddef>
#include <numbers>
#include <vector>

namespace companion {

class WhisperMel {
public:
    static constexpr int kRate = 16000, kFft = 400, kHop = 160, kBins = kFft / 2 + 1, kMel = 80;

    WhisperMel() {
        window_.resize(kFft);
        for (int i = 0; i < kFft; ++i) window_[i] = static_cast<float>(0.5 - 0.5 * std::cos(2.0 * std::numbers::pi * i / kFft));
        cos_.resize(static_cast<size_t>(kBins) * kFft);
        sin_.resize(cos_.size());
        for (int k = 0; k < kBins; ++k)
            for (int n = 0; n < kFft; ++n) {
                const double a = 2.0 * std::numbers::pi * ((static_cast<long long>(k) * n) % kFft) / kFft;
                cos_[static_cast<size_t>(k) * kFft + n] = static_cast<float>(std::cos(a));
                sin_[static_cast<size_t>(k) * kFft + n] = static_cast<float>(std::sin(a));
            }
        // Bandes mel (échelle Slaney, 0 à 8 kHz), normalisées par leur largeur.
        const auto toMel = [](double f) { return f < 1000.0 ? 3.0 * f / 200.0 : 15.0 + std::log(f / 1000.0) * 27.0 / std::log(6.4); };
        const auto toHz = [](double m) { return m < 15.0 ? 200.0 * m / 3.0 : 1000.0 * std::exp(std::log(6.4) / 27.0 * (m - 15.0)); };
        std::vector<double> edges(kMel + 2);
        const double m0 = toMel(0.0), m1 = toMel(kRate / 2.0);
        for (int i = 0; i < kMel + 2; ++i) edges[i] = toHz(m0 + (m1 - m0) * i / (kMel + 1));
        filters_.assign(static_cast<size_t>(kMel) * kBins, 0.f);
        for (int m = 0; m < kMel; ++m) {
            const double enorm = 2.0 / (edges[m + 2] - edges[m]);
            for (int k = 0; k < kBins; ++k) {
                const double f = static_cast<double>(kRate / 2) * k / (kBins - 1);
                const double down = (f - edges[m]) / (edges[m + 1] - edges[m]);
                const double up = (edges[m + 2] - f) / (edges[m + 2] - edges[m + 1]);
                filters_[static_cast<size_t>(m) * kBins + k] = static_cast<float>(std::max(0.0, std::min(down, up)) * enorm);
            }
        }
    }

    // Les `seconds` dernières secondes de `pcm` (16 kHz), complétées par du silence AU DÉBUT -> [kMel][frames] à plat
    // (frames = seconds * 100). Normalisation moyenne 0 / variance 1 du signal, comme do_normalize=True.
    std::vector<float> Compute(const std::vector<float>& pcm, int seconds = 8) const {
        const size_t len = static_cast<size_t>(kRate) * seconds;
        std::vector<float> x(len, 0.f);
        const size_t take = std::min(len, pcm.size());
        const size_t pad = len - take;
        std::copy(pcm.end() - static_cast<std::ptrdiff_t>(take), pcm.end(), x.begin() + static_cast<std::ptrdiff_t>(pad));
        double sum = 0, sq = 0;
        for (float v : x) sum += v;
        const double mean = sum / static_cast<double>(len);
        for (float v : x) sq += (v - mean) * (v - mean);
        const double inv = 1.0 / std::sqrt(sq / static_cast<double>(len) + 1e-7);
        for (auto& v : x) v = static_cast<float>((v - mean) * inv);

        const int frames = static_cast<int>(len / kHop);  // la dernière trame est retirée (comme la référence)
        std::vector<float> out(static_cast<size_t>(kMel) * frames);
        std::vector<float> frame(kFft), power(kBins), constPower;
        const long long half = kFft / 2;
        const auto at = [&](long long i) {  // padding miroir aux deux bouts
            const long long n = static_cast<long long>(len);
            if (i < 0) i = -i;
            if (i >= n) i = 2 * (n - 1) - i;
            return x[static_cast<size_t>(i)];
        };
        float maxLog = -1e30f;
        for (int t = 0; t < frames; ++t) {
            const long long start = static_cast<long long>(t) * kHop - half;
            // Trame entièrement dans le silence ajouté : toujours le même spectre, calculé une fois.
            const bool constant = start >= 0 && start + kFft <= static_cast<long long>(pad);
            if (!constant || constPower.empty()) {
                for (int n = 0; n < kFft; ++n) frame[n] = at(start + n) * window_[n];
                for (int k = 0; k < kBins; ++k) {
                    const float* c = &cos_[static_cast<size_t>(k) * kFft];
                    const float* s = &sin_[static_cast<size_t>(k) * kFft];
                    float re = 0, im = 0;
                    for (int n = 0; n < kFft; ++n) {
                        re += frame[n] * c[n];
                        im += frame[n] * s[n];
                    }
                    power[k] = re * re + im * im;
                }
                if (constant) constPower = power;
            }
            const std::vector<float>& p = constant ? constPower : power;
            for (int m = 0; m < kMel; ++m) {
                const float* f = &filters_[static_cast<size_t>(m) * kBins];
                double e = 0;
                for (int k = 0; k < kBins; ++k) e += static_cast<double>(f[k]) * p[k];
                const float l = static_cast<float>(std::log10(std::max(e, 1e-10)));
                out[static_cast<size_t>(m) * frames + t] = l;
                maxLog = std::max(maxLog, l);
            }
        }
        for (auto& v : out) v = (std::max(v, maxLog - 8.f) + 4.f) / 4.f;
        return out;
    }

private:
    std::vector<float> window_, cos_, sin_, filters_;
};

}  // namespace companion
