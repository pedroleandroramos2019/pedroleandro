# -*- coding: utf-8 -*-
"""
Gera os ícones do PWA a partir de assets/icon.png (o mesmo logo do app Electron:
carteira branca num quadrado do acento azul). Saída em src/renderer/icons/.

Uso:  python scripts/gerar-icones.py
Requer: Pillow  (pip install pillow)
"""
import os
from PIL import Image

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC  = os.path.join(RAIZ, "assets", "icon.png")
OUT  = os.path.join(RAIZ, "src", "renderer", "icons")
os.makedirs(OUT, exist_ok=True)

src = Image.open(SRC).convert("RGBA")

# cor de fundo dos ícones "maskable"/apple: amostra o azul do próprio quadrado do logo
# (assim o quadradinho arredondado se funde no campo cheio, sem emenda visível).
def cor_de_fundo():
    for px in ((0.18, 0.5), (0.5, 0.12), (0.82, 0.5), (0.5, 0.88)):
        p = src.getpixel((int(src.width * px[0]), int(src.height * px[1])))
        if len(p) < 4 or p[3] > 200:            # pixel opaco = está sobre o quadrado
            return (p[0], p[1], p[2], 255)
    return (37, 99, 235, 255)                   # fallback: #2563EB (acento padrão)

BG = cor_de_fundo()

def redim(size):
    return src.resize((size, size), Image.LANCZOS)

def salvar_any(size):
    redim(size).save(os.path.join(OUT, f"icon-{size}.png"))

def salvar_maskable(size, escala=0.76):          # zona segura ~= 76% (Android recorta em círculo/squircle)
    canvas = Image.new("RGBA", (size, size), BG)
    inner  = int(size * escala)
    g = src.resize((inner, inner), Image.LANCZOS)
    off = (size - inner) // 2
    canvas.paste(g, (off, off), g)
    canvas.save(os.path.join(OUT, f"icon-{size}-maskable.png"))

def salvar_apple(size=180, escala=0.82):         # iOS aplica o próprio arredondamento; sem canal alpha
    canvas = Image.new("RGBA", (size, size), BG)
    inner  = int(size * escala)
    g = src.resize((inner, inner), Image.LANCZOS)
    off = (size - inner) // 2
    canvas.paste(g, (off, off), g)
    canvas.convert("RGB").save(os.path.join(OUT, f"apple-touch-icon-{size}.png"))

salvar_any(192);      salvar_any(512)
salvar_maskable(192); salvar_maskable(512)
salvar_apple(180)
redim(32).save(os.path.join(OUT, "favicon-32.png"))
redim(16).save(os.path.join(OUT, "favicon-16.png"))

print("Fundo amostrado:", BG)
print("Icones gerados em:", OUT)
for f in sorted(os.listdir(OUT)):
    print("  ", f)
