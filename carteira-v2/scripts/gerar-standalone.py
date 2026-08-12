# -*- coding: utf-8 -*-
"""
Gera uma versão "standalone" do app Carteira: um único arquivo .html, sem
dependências de outros arquivos locais, para compartilhar com outras pessoas
(e-mail, WhatsApp, pen-drive, etc).

Quem receber só precisa dar duplo-clique para abrir no navegador. Cada pessoa
tem seus próprios dados, salvos localmente no navegador dela (localStorage) —
nada é sincronizado nem enviado para servidor algum; é a mesma lógica/cálculo
do app original, só que embutida num arquivo só.

Uso:  python scripts/gerar-standalone.py
Saída: standalone/Carteira.html
"""
import os
import re

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REND = os.path.join(RAIZ, "src", "renderer")
OUT_DIR = os.path.join(RAIZ, "standalone")
OUT = os.path.join(OUT_DIR, "CarteiraAurora.html")

os.makedirs(OUT_DIR, exist_ok=True)

with open(os.path.join(REND, "carteira.html"), encoding="utf-8") as f:
    html = f.read()

with open(os.path.join(REND, "css", "carteira.css"), encoding="utf-8") as f:
    css = f.read()

JS_FILES = ["10-config.js", "20-utils.js", "30-state.js", "40-persist.js", "50-ui.js", "60-app.js"]
blocos = []
for nome in JS_FILES:
    with open(os.path.join(REND, "js", nome), encoding="utf-8") as f:
        blocos.append(f"/* ===== {nome} ===== */\n" + f.read())
js_embutido = "\n\n".join(blocos)

# embute o CSS no lugar do <link rel="stylesheet">
html, n_css = re.subn(
    r'<link rel="stylesheet" href="css/carteira\.css"\s*/>',
    lambda m: f"<style>\n{css}\n</style>",
    html,
)
if n_css != 1:
    raise SystemExit(f"esperava 1 <link> do css/carteira.css, encontrei {n_css}")

# remove as 6 tags <script src="js/...."></script>
html, n_js = re.subn(r'[ \t]*<script src="js/[^"]+"></script>\n?', "", html)
if n_js != len(JS_FILES):
    raise SystemExit(f"esperava {len(JS_FILES)} tags <script src=js/...>, encontrei {n_js}")

# injeta um único bloco <script> inline antes de </body>
aviso = (
    "<!-- Arquivo gerado automaticamente por scripts/gerar-standalone.py — "
    "não editar à mão; edite os fontes em src/renderer/ e gere de novo. -->\n"
)
html = html.replace("</body>", f"<script>\n{js_embutido}\n</script>\n</body>")
html = html.replace("<!DOCTYPE html>", "<!DOCTYPE html>\n" + aviso, 1)

with open(OUT, "w", encoding="utf-8") as f:
    f.write(html)

print("Gerado:", OUT)
print("Tamanho:", os.path.getsize(OUT), "bytes")
