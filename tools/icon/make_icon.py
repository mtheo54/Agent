"""Icône d'Omnis (assets/omnis.ico) au style abrasion : carré noir, « o » en trait creux, petit carré ambre.

Chaque taille est dessinée à part (x8 puis réduite) pour rester nette dans la barre des tâches et près de
l'horloge (16 px). Relancer après une retouche : python tools/icon/make_icon.py
"""
import pathlib

from PIL import Image, ImageDraw

SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256]
AMBER = (255, 210, 122, 255)
WHITE = (242, 242, 242, 255)


def draw(size: int) -> Image.Image:
    k = 8
    S = size * k
    im = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    r = S * 0.2
    d.rounded_rectangle([0, 0, S - 1, S - 1], radius=r, fill=(5, 6, 10, 255))
    # Bordure fine (le « + » des encadrés serait illisible en 16 px).
    if size >= 32:
        d.rounded_rectangle([S * 0.02, S * 0.02, S * 0.98 - 1, S * 0.98 - 1], radius=r * 0.9, outline=(61, 61, 61, 255), width=max(k, S // 64))
    # Le « o » creux : anneau plus épais en petite taille pour rester visible.
    stroke = S * (0.13 if size <= 20 else 0.1 if size <= 32 else 0.075)
    cx, cy, rad = S * 0.46, S * 0.52, S * 0.29
    d.ellipse([cx - rad, cy - rad, cx + rad, cy + rad], outline=WHITE, width=int(stroke))
    # Le carré ambre du badge, en bas à droite.
    q = S * (0.2 if size <= 20 else 0.16)
    x0, y0 = S * 0.86 - q, S * 0.86 - q
    d.rectangle([x0, y0, x0 + q, y0 + q], fill=AMBER)
    return im.resize((size, size), Image.LANCZOS)


def main() -> None:
    root = pathlib.Path(__file__).resolve().parents[2]
    imgs = [draw(s) for s in SIZES]
    out = root / "assets" / "omnis.ico"
    imgs[-1].save(out, format="ICO", sizes=[(s, s) for s in SIZES], append_images=imgs[:-1])
    print(out, out.stat().st_size, "octets")


if __name__ == "__main__":
    main()
