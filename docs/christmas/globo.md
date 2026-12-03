# Globo de neve ao curtir

Em dezembro, o coração do card permite curtir pela galeria. O modal e a página da publicação usam o mesmo fluxo. Cada alteração espera a resposta da API. Só a transição para curtido inicia o globo. A galeria consulta o estado da curtida no primeiro clique quando ainda não o conhece. A animação usa apenas os dados dessa interação e não consulta a API.

Uma instância do efeito reutiliza o renderer em curtidas próximas e libera o contexto após o uso. Medium usa geometria 3D simplificada e reflexos de Fresnel. O caminho dos presets superiores inclui transmissão física e a iluminação HDR já publicada pelo pipeline natalino. Lite, Fallback, telas pequenas com ponteiro de toque e falhas de WebGL2 usam a árvore pré-renderizada pelo Cycles e 72 partículas simuladas em 3D e desenhadas no Canvas 2D. Cinco intervalos consecutivos de pelo menos 100 ms após o início da primeira renderização também fazem as próximas curtidas da sessão usarem Canvas 2D. Movimento reduzido mostra somente o globo estático por 620 ms com uma saída em opacidade.

A animação dura cerca de 2,05 s quando os frames chegam em tempo regular. Se o navegador atrasar, o relógio limita o salto entre frames para preservar a entrada e a dissolução. A simulação aplica impulso, gravidade, resistência do ar e colisões com a esfera e o piso.

## Validação

Os testes de navegador usam publicações e respostas de API simuladas. O modo `globe` exercita criação e remoção da curtida, falha HTTP 503, curtidas consecutivas, modal, página individual, tema claro e escuro, viewport mobile, fallback sem WebGL2 e movimento reduzido. Também confirma que a curtida fora de dezembro não solicita os assets natalinos.

```bash
NEXT_PUBLIC_API_BASE_URL=http://mural-fixture.test yarn dev --port 3471
# Em outro terminal, com Playwright Core e Chromium instalados
MURAL_BROWSER_TASK=globe CHROME_BIN=/caminho/do/chromium node tests/christmas/browser.mjs
yarn test:christmas
```

Defina `MURAL_PLAYWRIGHT_MODULE` se o Playwright Core estiver instalado fora do projeto. Defina `MURAL_RECORD_GLOBE=1` para gravar a sessão mobile se o FFmpeg do Playwright estiver disponível.

As [capturas](screenshots/globo/) foram feitas em Chrome 158 na build de produção. O desktop usou 1440 × 1000 e o mobile emulado, 390 × 844. O teste desktop forçou SwiftShader. Na medição final de 35 frames com oito publicações, incluindo a inicialização do 3D, a média foi 387,3 ms e o P95 foi 1666,5 ms. Essa amostra mede renderização por software com inicialização e não caracteriza a fluidez em uma GPU física.
