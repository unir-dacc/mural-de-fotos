# Neve natalina

A neve da galeria usa três planos. Metade dos flocos fica ao fundo, 35% ocupa o plano intermediário e 15% aparece em primeiro plano. Os planos têm velocidades, tamanhos, opacidades, brilho e parallax próprios. Os flocos mais próximos tendem a aparecer nas margens. O shader combina velocidades terminais, ruído, vento amortecido e rotação. O campo do cursor usa a posição atual em todos os frames, mesmo com o ponteiro parado.

A máscara de proteção usa um quarto da resolução em cada eixo. ResizeObserver, IntersectionObserver, mudanças na galeria e rolagem agendam atualizações agrupadas. As zonas opacas preservam os pixels dos cards, vídeos, controles e painel do modal. As bordas suaves deixam a neve passar gradualmente para os vãos e as margens. O WebGL mantém um único draw call para os três planos e usa a máscara para descartar partículas nos trechos preenchidos.

No modo Lite, o Canvas 2D trabalha com 260 flocos em telas pequenas ou 480 nas maiores, com três texturas procedurais reutilizadas, limite de resolução e desenho a aproximadamente 30 Hz. Com movimento reduzido, a neve atmosférica não é executada. A simulação do globo de curtida é separada.

## Reproduzir a comparação

A referência é a master `6691a62`. As duas versões usam oito publicações simuladas, o mesmo recorte de galeria e fotografias de arquivo da NASA. O modo de teste recebe os JPEGs de uma pasta local. As fotografias não fazem parte do bundle de produção. Os cartões exibem títulos de teste da fixture.

- [Apollo 17, vista da Terra](https://images.nasa.gov/details/as17-148-22727)
- [Pegada lunar](https://images.nasa.gov/details/as11-40-5878)
- [Aldrin na superfície da Lua](https://images.nasa.gov/details/as11-40-5931)
- [Descida do módulo lunar](https://images.nasa.gov/details/as11-40-5868)
- [Saturn Apollo Program](https://images.nasa.gov/details/6901250)
- [Apollo 17, panorama da estação 5](https://images.nasa.gov/details/as17-145-22162)

```bash
mkdir -p /tmp/mural-snow-photos
for id in as17-148-22727 as11-40-5878 as11-40-5931 as11-40-5868 6901250 as17-145-22162; do
  curl -fLsS "https://images-assets.nasa.gov/image/$id/$id~small.jpg" \
    -o "/tmp/mural-snow-photos/$id.jpg"
done

NEXT_PUBLIC_CHRISTMAS_DEBUG=true NEXT_PUBLIC_API_BASE_URL=http://mural-fixture.test \
  node_modules/.bin/next dev -p 3471

# Em outro terminal, com Chromium e Playwright Core disponíveis.
MURAL_BROWSER_TASK=snow MURAL_SNOW_PHOTOS=/tmp/mural-snow-photos \
  MURAL_TEST_OUTPUT=/tmp/mural-snow-after CHROME_BIN=/caminho/do/chromium \
  node tests/christmas/browser.mjs
```

Use `MURAL_SNOW_BASELINE=1` e `MURAL_URL` com o servidor da master para registrar a referência. Use `MURAL_PLAYWRIGHT_MODULE` se o Playwright Core estiver fora do projeto e `MURAL_RECORD_SNOW=1` para gerar um vídeo mobile.

## Comparação e métricas

[Desktop escuro](screenshots/neve/desktop-dark.jpg), [desktop claro](screenshots/neve/desktop-light.jpg), [modal escuro](screenshots/neve/modal-dark.jpg), [modal claro](screenshots/neve/modal-light.jpg), [rolagem](screenshots/neve/scroll-dark.jpg), [mobile](screenshots/neve/mobile.jpg), [sem WebGL2](screenshots/neve/no-webgl.jpg), [movimento reduzido](screenshots/neve/reduced.jpg) e [vídeo mobile com rolagem](screenshots/neve/neve-mobile.webm).

A comparação dos PNGs mediu as mesmas regiões nas duas versões. Nenhum dos 71.550 pixels no recorte da primeira foto ou dos 390.000 no recorte da mídia aberta no modal mudou, tanto no tema claro quanto no escuro.

Chrome 158.0.8127.107 com SwiftShader em um Ryzen 7 5700U, DPR 1. O desktop usou 1920 × 1000 e o mobile emulado usou 390 × 844. Medium e High foram fixados pelo painel de desenvolvimento para permitir a comparação. A seleção automática foi exercitada em mobile, com WebGL2 bloqueado e com movimento reduzido. Os dados completos estão em [antes](neve-metricas-antes.json) e [depois](neve-metricas-depois.json).

| Cenário | Flocos antes → depois | FPS antes → depois | Frame médio antes → depois | P95 antes → depois | Draw calls da cena antes → depois |
| --- | ---: | ---: | ---: | ---: | ---: |
| Medium escuro | 1.536 → 2.765 | 12,0 → 4,4 | 83,5 → 226,0 ms | 855 → 1.135 ms | 53 → 69 |
| High escuro | 2.816 → 5.069 | 2,2 → 1,3 | 449,6 → 742,9 ms | 4.156 → 4.055 ms | 69 → 69 |
| Medium claro | 1.536 → 2.765 | 9,2 → 3,5 | 108,9 → 287,5 ms | 1.358 → 903 ms | 69 → 69 |
| Lite, mobile emulado | CSS → 260 | — → 63,0 | — → 15,9 ms | — → 18 ms | — |
| Lite, sem WebGL2 | CSS → 480 | — → 37,8 | — → 26,4 ms | — → 20 ms | — |

O FPS contabiliza os callbacks do navegador. O Canvas 2D desenha em cadência própria. Draw calls são um instantâneo da cena inteira e variam quando o frame inclui a passagem de sombras. O orçamento da neve permanece em um draw call WebGL. O benchmark por software apresentou piora de frame médio nos três cenários 3D e alta variação entre janelas. A qualidade automática continua podendo reduzir a cena para Lite. Falta medir a fluidez em GPU física e em um celular real.
