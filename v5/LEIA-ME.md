# Tasca dos Greens · v5

Igual à v4 (estrutura da v3, visual da v2, entrar/criar conta, promoção 48h), com o logótipo novo:
a caneca de cerveja com trevo e a faixa "TASCA DOS GREENS".

## Imagens (`img/`), todas cortadas de `logo-master.png (PNG transparente)`
`favicon.ico` + `favicon-32/48/64.png`, `apple-touch-icon.png`, `icon-192/512.png`, `logo-nav.png` (menu),
`crest-1024.png` / `crest-512.png` (transparentes, centrados) (topo, pop-up, final), `hero-bg.jpg`, `og-image.jpg` (1200×630, partilhas),
`telegram-avatar-640.jpg` / `-1024.jpg` (foto do canal, com margem para o recorte redondo).

Os logótipos das casas e os boletins continuam partilhados com a v3 (`../v3/img/partners/`, `../v3/data/boletins.json`).
Casas, links e promoção: bloco `CONFIG` no fim do `index.html`.

## Fundo de estádio interativo
Fundo em `<canvas id="pitchbg">` desenhado com código próprio (no fim do `index.html`, "Fundo interativo"):
relvado em perspetiva com riscas e linhas, 4 torres de holofotes e partículas douradas.
- O rato (ou inclinar o telemóvel) move a câmara e acende mais o holofote mais perto.
- Ao fazer scroll a câmara avança pelo relvado.
- As partículas fogem do cursor.
- Com "reduzir movimento" ativo no sistema fica uma imagem parada.
