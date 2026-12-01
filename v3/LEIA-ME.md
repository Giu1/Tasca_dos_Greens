# Tasca dos Greens · v3

Abre `index.html` num browser (ou em `…/Tasca_dos_Greens/v3/` no GitHub Pages).

## Secções
1. **Topo**: emblema novo com dois boletins de exemplo.
2. **Ementa VIP**: as 4 casas, cada uma abre os passos. Botões "VIP grátis" (link de afiliado) e "Entrar no grupo".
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
  "meses": [ { "nome": "Dezembro 2026", "unidades": 12.4 } ],   // null = ainda sem número (+00u)
  "boletins": [
    {
      "id": "0413", "data": "2026-12-01", "hora": "16:30",
      "tipo": "Múltipla",           // Simples / Múltipla
      "live": false,                // is_live no bot
      "canal": "free",              // free / vip
      "pernas": [ { "jogo": "Frankfurt – Leipzig", "mercado": "+2.5 golos", "odd": 1.58 } ],
      "odd": 2.64,                  // odd total
      "stake": 1,                   // stake_pct do bot (1% da banca = 1u)
      "codigos": [ { "casa": "Fairpari", "codigo": "ABC123" } ],   // booking_codes
      "resultado": "green"          // green / red / nula / pendente
    }
  ]
}
```
Lucro por boletim: green = stake × (odd − 1), red = −stake, nula/pendente = 0.
Com `exemplo: false`, a taxa de green e o lucro do topo passam a ser calculados dos últimos 30 dias.

## Imagens (`img/`)
Todas cortadas do logótipo mestre (`logo-master.jpg`):
`favicon.ico` + `favicon-32/48/64.png` (caneca), `apple-touch-icon.png`, `icon-192/512.png`,
`logo-nav.png` (emblema redondo do menu), `crest-1024.jpg` / `crest-512.jpg` (emblema),
`hero-bg.jpg` (fundo desfocado do topo), `og-image.jpg` (1200×630, partilhas),
`telegram-avatar-640.jpg` / `-1024.jpg` (foto do canal, já com margem para o recorte redondo).
