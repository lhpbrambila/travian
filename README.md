# Travian Idle v1.10.0

Jogo idle de aldeias, tropas e comércio. Salva no aparelho e, opcionalmente, na nuvem (Supabase).

## Estrutura

```
index.html              página (Tailwind via CDN)
css/style.css           animações da aldeia
css/tailwind-fallback.css  estilos de reserva, usados só se o CDN do Tailwind não carregar
js/combat.js            combate: baixas do defensor, seleção de tropas, velocidade
js/events.js            eventos aleatórios
js/market.js            preços dinâmicos, ofertas das vizinhas, ofertas próprias
js/missions.js          missões
js/stats.js             estatísticas e gráficos
js/pwa.js               instalação, modo offline e notificações
js/research.js          árvore de pesquisa da Academia
js/world.js             senhores NPC, alianças simuladas, diplomacia, espionagem, ranking, oásis
js/adventures.js        aventuras e expedições
js/ui-extra.js          telas e ações da v1.9 (pesquisa, expedições, reforços, diplomacia, ranking, oásis)
js/game.js              o jogo (estado, simulação, telas)
sw.js                   service worker (cache offline)
manifest.webmanifest    dados do app instalável
icons/                  ícones
tests/modulos.test.js   testes dos módulos (node tests/modulos.test.js)
```

Os módulos em `js/` são funções puras (sem acesso à tela), por isso rodam em Node nos testes.
Todo o resto fica em `js/game.js`.

## Como publicar

O modo offline e a instalação como app exigem **HTTPS** (GitHub Pages, Netlify, etc.) ou `localhost`.
Abrir o `index.html` direto do disco (`file://`) funciona para jogar, mas sem instalar e sem offline.

Teste local: `python3 -m http.server 8080` dentro desta pasta e abra `http://localhost:8080`.

Ao publicar uma versão nova, troque `VERSION` em `sw.js` para os aparelhos baixarem os arquivos novos.

## Novidades da v1.10.0 — um mapa que vale a pena explorar
- **Saque por distância:** quanto mais longe o alvo, maior o butim (+4% por campo além de 5, até ×2,5 aos ~42 campos). Aparece no modal do alvo e na confirmação de envio.
- **64 senhores NPC com territórios:** o mapa é dividido em blocos de 12×12, cada um com um senhor dono. Ataques recebidos podem vir de até 22 campos de distância (com aviso de horas).
- **Pontos de interesse raros (~29 por mapa), sempre visíveis:**
  - Ruínas Antigas: dão 1 relíquia (+2% de produção em todas as aldeias, para sempre). Só uma vez.
  - Fortalezas Bárbaras: defesa alta e butim enorme; reabastecem 72 h depois.
  - Mercado do Deserto: envie uma comitiva (qualquer tropa); o mercado abre por 6 h com troca 500→700 (até 4x) e pergaminho de pesquisa (até 2x).
- **Radar maior e atalhos:** pontos raros, territórios por aliança, origem dos ataques, botões de ir direto às suas aldeias e ao ponto mais próximo, e lista completa de pontos do mundo.
- 3 novas missões (relíquias e mercado). Saves antigos continuam funcionando (a posição dos senhores muda por causa dos territórios).

## Ajuste de frequência (v1.9.6)

Invasões agora acontecem a cada 5 a 12 horas (antes, a cada poucos minutos depois da paz), com 6 horas de folga quando a paz acaba. Eventos raros ocorrem a cada 5 a 14 horas (antes, a cada 40 a 110 minutos).

## Novidades da v1.9.0

- **Academia e pesquisa** (aba Quartel > Pesquisa): Armamento, Armadura, Logística, Pilhagem, Espionagem, Medicina e Cartografia. O nível da pesquisa não passa do nível da Academia (requer Edifício Principal Nv.4 e Quartel Nv.2). Valem para todas as aldeias.
- **Aventuras e expedições** (Quartel > Expedições): 3 aventuras novas a cada 3 h, em 5 tipos e 5 dificuldades. Chance de sucesso depende da força enviada; rendem recursos e pergaminhos (cada um corta 2 h de uma pesquisa). Vagas: 1, 2 no Quartel Nv.4, 3 no Nv.8.
- **Espionagem:** envie Espiões a aldeias e oásis pelo mapa. O relatório traz a defesa com a precisão do resultado. Sem espiões, a defesa do alvo aparece só como estimativa (faixa).
- **Senhores NPC com personalidade:** parte das aldeias bárbaras tem um senhor (Belicoso, Mercador, Defensivo, Ardiloso) que muda defesa, saque, recuperação e quem ataca você. Atacar piora a relação; presentes melhoram.
- **Alianças simuladas e diplomacia** (Aliança > Diplomacia): 4 alianças NPC. Pacto de não agressão (exige sua aliança): elas não atacam, mandam ajuda na defesa e tributo a cada 8 h. Guerra: atacam mais forte, mas o saque contra elas rende +25%.
- **Reforços entre suas aldeias** (Quartel > Reforços): as tropas ficam estacionadas, somam na defesa e podem ser chamadas de volta.
- **Oásis:** vagas conforme a Residência (1, 2 no Nv.3, 3 no Nv.6, 4 no Nv.10), oásis dourados raros com dois bônus, painel no Mapa com os mais próximos e opção de abandonar.
- **Ranking** (Metas > Ranking): jogadores e alianças. Os senhores NPC crescem com o tempo.
- **Renomear colônia** uma única vez (resumo da aba Campos). A capital mantém o nome.
- **13 missões novas** (categoria Mundo).
- **Balanceamento:** recompensas de expedição reduzidas em ~33% depois de medir o retorno por hora contra a produção de uma aldeia; custos de pesquisa e pactos calibrados (veja `tests/` e os números abaixo).

### Números do balanceamento (v1.9.0)

| Item | Valor |
|---|---|
| Expedição Fácil / Moderada / Difícil / Perigosa / Lendária | força 90 / 260 / 620 / 1300 / 2500; butim 600 / 1500 / 3200 / 6000 / 10000 |
| Pesquisa Nv.1 | ~930 recursos; Nv.10 de Armamento ~33 mil (total ~146 mil por +50%) |
| Pacto | 400 de cada recurso (+400 por pacto já firmado); paz após guerra: 300 de cada |
| Presente a um senhor | 250 de cada recurso: +10 de relação (+15 para Mercadores) |
| Ajuda aliada na defesa | até 12% da força da aliança, limitada a 60% da sua defesa + 60 |

## Novidades da v1.8.0

- **Ataque com escolha de tropas:** quantidade por unidade, botões Todas/Metade/Nenhuma, previsão de resultado, defesa que sobra em casa. A marcha anda na velocidade da tropa mais lenta.
- **Baixas na defesa:** o defensor perde 0,5 × (ataque/defesa)^1,3 das tropas quando vence, e de 50% a 90% quando perde.
- **Fila de obras:** 2 vagas + 1 a cada 4 níveis do Edifício Principal (Nv.4: 3, Nv.8: 4).
- **Mercado:** preços que oscilam por recurso, câmbio da troca instantânea baseado neles, ofertas das aldeias vizinhas (renovam a cada 20 min) e ofertas próprias com preço livre.
- **Eventos aleatórios:** tempestade, seca, colheita farta, ventos favoráveis, festival (obras 25% mais rápidas), caravana de mercadores raros e viajante generoso.
- **Metas:** 22 missões com recompensa em recursos (aba Metas).
- **Resumo na tela inicial** e **alertas de estoque** (armazém/celeiro cheio ou cereal acabando).
- **Estatísticas:** contadores e gráficos das últimas 24 h.
- **App instalável, offline e notificações.**

## Notificações: o que dá e o que não dá

Os avisos (obra pronta, treino concluído, invasão a caminho, resultado de batalha, estoque cheio, missão concluída) chegam
**enquanto o jogo está aberto**, mesmo em segundo plano ou com o app instalado. Com o app totalmente fechado nenhum navegador consegue
avisar sem um servidor de push; ao reabrir, o jogo recalcula tudo o que aconteceu enquanto você estava fora.
No iPhone, instale pelo Safari (Compartilhar → Adicionar à Tela de Início).

## Compatibilidade de saves

Saves antigos (v1.4 em diante) são migrados automaticamente. Os campos novos (estatísticas, histórico, eventos, mercado) nascem vazios.
