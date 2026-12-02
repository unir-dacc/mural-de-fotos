# Topo natalino do mural

Na rota `/mural`, a faixa decorativa fica no fluxo da página e sai da tela ao rolar. O cabeçalho translúcido permanece fixo no topo. A faixa mede 64 px no desktop do teste e 38 px no mobile. A barra de navegação mede 53 px nos dois casos. No tema claro, o verde escuro da navegação preserva os mesmos controles de alto contraste sobre a página clara.

Cada canto usa um arranjo original de pinheiro, pinhas, frutos e laço modelado, produzido pelo Cycles e entregue em WebP transparente. As duas imagens somam cerca de 139 KiB e mantêm suas proporções. Um Canvas 2D desenha apenas o cordão e seus pontos de luz. A simulação reaproveita o pêndulo amortecido existente e pausa quando a faixa sai da viewport ou a aba fica oculta. Com movimento reduzido, animações desligadas ou preset Fallback, a composição permanece estática.

O botão **Gráficos** fica na barra principal, inclusive no mobile. A indicação mostra o preset selecionado nas preferências, inclusive **Auto**. O painel conserva controles de temporada, qualidade, movimento e métricas.

## Capturas reais

Chrome 158 em `/mural`, com dados de teste, preset Lite e movimento reduzido. Cada par mostra a mesma viewport, o mesmo tema e o mesmo recorte de 460 px a partir do topo da página. A referência anterior é o commit `8a71f0a`.

| Viewport | Tema | Antes | Depois |
|---|---|---|---|
| Desktop 1440 × 900 | Escuro | [Captura](screenshots/topo/antes-desktop-dark.jpg) | [Captura](screenshots/topo/depois-desktop-dark.jpg) |
| Desktop 1440 × 900 | Claro | [Captura](screenshots/topo/antes-desktop-light.jpg) | [Captura](screenshots/topo/depois-desktop-light.jpg) |
| Mobile 390 × 844 | Escuro | [Captura](screenshots/topo/antes-mobile-dark.jpg) | [Captura](screenshots/topo/depois-mobile-dark.jpg) |
| Mobile 390 × 844 | Claro | [Captura](screenshots/topo/antes-mobile-light.jpg) | [Captura](screenshots/topo/depois-mobile-light.jpg) |

## Validação

- O teste de navegador conferiu os dois ramos visíveis, a faixa acima da navegação, o cabeçalho fixo após rolagem, o menu móvel ancorado à barra e a ausência de rolagem horizontal a 320 px. Conferiu também a abertura do painel de gráficos pelo teclado, a troca de Lite para Medium e a animação do cordão com movimento permitido.
- Passaram os sete testes unitários, os fluxos do mural com API simulada, a ativação sazonal, o manifesto indisponível e o fallback sem WebGL2.
- O teste reduzido do pipeline offline produziu os dois novos WebPs e validou o manifesto completo. Os GLBs, as texturas da árvore e as outras imagens publicadas mantêm os hashes da V3.1.
- O build com Next.js 15.2.3 gerou 16 rotas. A conferência separada de TypeScript e ESLint manteve os diagnósticos preexistentes.

Para repetir as capturas, configure o navegador e a fixture conforme o [guia](README.md) e execute o teste com `MURAL_BROWSER_TASK=header`. Para capturar a versão anterior, aponte para um build local de `8a71f0a` e acrescente `MURAL_LEGACY_HEADER=1`.
