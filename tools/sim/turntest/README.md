# Tours de parole (Silero VAD + Smart Turn v3)

- `meltest.cpp` : `WhisperMel` (C++) contre la référence Python de Pipecat (`_whisper_features.py`) ; écart max ~2e-5,
  probabilité Smart Turn identique à 4 décimales (prises de voix d'Omnis, coupées ou entières).
- `segtest.cpp` : découpage (hésitation gardée, fin de phrase rapide, coupure de secours à 2 s, repli énergie).
  `g++ -std=c++20 -O2 -Isrc tools/sim/turntest/segtest.cpp -pthread && ./a.out`
- `ortturn.cpp` : les modèles via ONNX Runtime (exécutable Windows) sur un fichier 16 kHz float.
