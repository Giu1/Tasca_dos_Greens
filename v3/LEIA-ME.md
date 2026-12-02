# Tasca dos Greens · v3

Abre `index.html` num browser (ou em `…/Tasca_dos_Greens/v3/` no GitHub Pages).

## Secções
1. **Topo**: emblema novo com dois boletins de exemplo.
2. **Ementa VIP**: um cartão por casa (logótipo, tempo de VIP grátis, botões "VIP grátis" e "Entrar no grupo").
3. **Resultados**: meses + "Boletins do dia", lidos de `data/boletins.json`.
4. **Parceiros**: logótipo, bónus reais de cada casa, oferta VIP, código e "Criar conta".

## Editar
- Casas, bónus, códigos, links e links do Telegram: bloco `CONFIG` no fim do `index.html`.
- `CONFIG.telegram` (canal grátis) e `CONFIG.grupoVip` ainda estão `https://t.me/`.

## Ligar ao bot de boletins
O bot só precisa de escrever (ou fazer commit de) `data/boletins.json`. O site lê-o ao abrir.
Se o ficheiro não carregar, usa os exemplos embutidos no `index.html` (`FALLBACK`).

```json
{
  "exemplo": false,                 // true mostra o aviso "Exemplo" e esconde os números do topo
  "atualizado": "2026-12-01T22:30:00Z",
  "membros": "2.800+",
  "kpis": { "greens": 77, "reds": 22 },  // opcional: números do topo (30 dias). Se faltar, calculados dos boletins
  "meses": [ { "nome": "Dezembro 2026", "greens": 18, "reds": 7 } ],   // null = ainda sem número (00%). Se faltar, é calculado dos boletins
  "boletins": [
    {
      "id": "0413", "data": "2026-12-01", "hora": "16:30",
      "tipo": "Múltipla",           // Simples / Múltipla
      "live": false,                // is_live no bot
      "canal": "free",              // free / vip
      "pernas": [ { "jogo": "Frankfurt – Leipzig", "mercado": "+2.5 golos", "odd": 1.58 } ],
      "odd": 2.64,                  // odd total
      "codigos": [ { "casa": "Fairpari", "codigo": "ABC123" } ],   // booking_codes
      "resultado": "green"          // green / red / nula / pendente
    }
  ]
}
```
Resultados em greens e reds (sem unidades). Taxa de green = greens ÷ (greens + reds); nulas e pendentes não contam.
Com `exemplo: false`, a taxa de green e greens/reds do topo passam a ser calculados dos últimos 30 dias.

## Imagens (`img/`)
Todas cortadas do logótipo mestre (`logo-master.jpg`):
`favicon.ico` + `favicon-32/48/64.png` (caneca), `apple-touch-icon.png`, `icon-192/512.png`,
`logo-nav.png` (emblema redondo do menu), `crest-1024.jpg` / `crest-512.jpg` (emblema),
`hero-bg.jpg` (fundo desfocado do topo), `og-image.jpg` (1200×630, partilhas),
`telegram-avatar-640.jpg` / `-1024.jpg` (foto do canal, já com margem para o recorte redondo).

## Promoção especial 48h (pop-up)
No `CONFIG.promo` do `index.html`:
- `ativo: true` / `false` liga ou desliga o pop-up.
- `inicio` (data e hora de início) e `horas` (48). Antes do início mostra "Abre em", durante mostra "Fecha em", depois desaparece sozinho.
- `link`: link do grupo especial (ainda `https://t.me/`).
- Para testar sem mexer no ficheiro: `?promo=on` ou `?promo=off` no fim do link.
Quem fecha o pop-up fica com um botão pequeno no canto para o voltar a abrir.

## Contas (registo e login)

O botão **Entrar** no topo vem de `../conta/`. Configuração e instalação: `../conta/GUIA-CONTAS.md`.
