# Natal no Mural UNIR

A opção sazonal vive no frontend web. A página inicial conserva a galeria e seus pontos de entrada. Uma camada transparente desenha a guirlanda e, em janelas a partir de 1680 px, a árvore nas margens disponíveis. **Cinema**, no cabeçalho, abre uma cena de tela cheia com a mesma vegetação, presentes interativos e até quatro fotografias públicas recentes.

## Executar localmente

Com Node.js 22 e Yarn Classic:

```sh
yarn install --frozen-lockfile
NEXT_PUBLIC_API_BASE_URL=http://localhost:4000 yarn dev
```

Abra `http://localhost:3000/mural`. Use a URL da API do seu ambiente, com o prefixo definido pelo backend se houver. Abra **Preferências da temporada**, selecione **Natal ativado** e aplique. Em dezembro, a opção automática usa `America/Porto_Velho`. Entre em **Cinema** pelo cabeçalho e ajuste a qualidade pelo ícone de controles. **Cinematic** é o preset de maior qualidade. Use **Sair** ou Escape para retornar.

As preferências ficam no navegador. O modo claro/escuro é independente. Na preferência de movimento reduzido ou com **Animar a cena** desligado, a cena desenha quadros estáticos sob demanda. A navegação por teclado e toque tem botões e links equivalentes às áreas 3D clicáveis.

## Arquitetura

| Camada | Arquivos | Responsabilidade |
|---|---|---|
| Integração | `app/layout.tsx`, `components/header.tsx`, `components/photo-modal.tsx`, `components/skeleton-loader.tsx` | Provedor sazonal, controles e ganchos visuais sobre a navegação existente |
| Tema e controles | `seasonal-provider.tsx`, `seasonal-experience.tsx`, `settings.tsx`, `styles/themes/christmas.css`, `lib/christmas/preferences.ts` | Persistência validada, estados sazonais, presets, ajustes e estilos |
| Tela cheia e API | `cinematic-experience.tsx`, `lib/christmas/gallery.ts` | Diálogo, foco, Escape e links para o modal existente via `/?post=ID` |
| Motor | `graphics-canvas.tsx`, `graphics-engine.ts` | WebGL2, contextos exclusivos, câmera, raycasting, iluminação, métricas e descarte |
| Geometria e GLSL | `vegetation.ts`, `decorations.ts`, `snowfall.ts`, `atmosphere.ts`, `lib/christmas/physics.ts` | Pinheiro, folhagem, cordões, ornamentos, presentes, neve, névoa e dinâmica |

O WebGL foi implementado diretamente com Three.js r179.1 e suas declarações TypeScript r179.0. A galeria é DOM com CSS. O motor usa um canvas por vez, carregado dinamicamente quando a temporada está ativa. O modo Cinema e a consulta das suas fotos são carregados quando o usuário abre o diálogo. Os utilitários de controle do React Three Fiber, Drei, Rapier e GSAP foram dispensados porque a cena tem um ciclo de renderização, um conjunto limitado de animações e forças com solução local. Os passes de pós-processamento são os do próprio Three.js.

- Tronco e galhos usam tubos poligonais e agulhas trianguladas de cores variadas. A geometria agrega a copa em poucos meshes. A qualidade muda a tesselação e a densidade de folhagem.
- O shader da copa modula flexão por altura, distância ao ponto de fixação e fase de cada galho. O mesmo cálculo roda para os pontos que sustentam enfeites e luzes. O campo de vento combina três escalas de ruído interpolado. A projeção do ponteiro é recalculada em cada quadro e a força decai com a distância e com o amortecimento temporal.
- Os ornamentos usam dois eixos de pêndulo, massa, comprimento, gravidade, amortecimento e integração semi-implícita com subpassos. Corpos, fios e bulbos usam instancing. Os presentes são abertos com raycasting ou pelo botão acessível.
- A neve usa atributos por partícula e GLSL para calcular trajetória, velocidade terminal aproximada com arrasto, repulsão e opacidade. Não há elementos DOM por partícula. A névoa combina atenuação exponencial em profundidade e uma camada atmosférica aditiva com ruído de valor.
- A cena usa materiais metálicos, cerâmicos e com clearcoat, um mapa ambiente HDR gerado com PMREM, luzes direcionais e pontuais, sombras PCF e tone mapping ACES. No Cinema, há bloom por luminância, SSAO e profundidade de campo conforme o preset. O brilho dos bulbos na cena transparente usa uma nuvem de pontos com halo.
- O modo Auto adapta o DPR com tempo de quadro medido. A qualidade manual usa o preset ou seus ajustes até o limite físico do buffer do navegador. O motor pausa em abas ocultas ou canvas fora da viewport, libera recursos ao desmontar e oferece nova tentativa no Cinema após perda de contexto. O tempo de renderização do painel é o tempo de submissão na CPU.

A cena pede o feed existente sem credenciais e exige explicitamente `public: true`. São usados os URLs da mídia de capa, com tamanho e proporção preservados. As fotografias seguem os controles do navegador para texturas WebGL. Se o armazenamento impedir CORS, os links textuais permitem abrir os posts pelo fluxo existente. O motor gráfico não recebe credenciais de sessão.

## Assets e licenças

| Recurso | Origem e licença | Formato, tamanho e finalidade |
|---|---|---|
| Pinheiro, agulhas, ramos, ornamentos, presentes, piso e guirlanda | Gerados pelo código da feature no repositório | Geometrias e buffers em memória. Sem download de modelos. |
| Papel, tecido, madeira e halo | Gerados pelo código da feature no repositório | CanvasTexture em RGBA de 64–512 px. De 16 KiB a 1 MiB por textura base, antes dos mipmaps. Sem arquivos raster de ambientação. |
| Reflexos | RoomEnvironment, parte do Three.js, MIT | Mapa radiométrico local processado por PMREM. Sem EXR ou HDRI externo. |
| Fotografias da experiência | API do Mural UNIR, com os mesmos direitos do conteúdo original | Até quatro capas públicas. Tamanho e formato determinados pela API. |
| Imagens de validação | Ilustrações SVG geradas pela fixture local e vídeo H.264 produzido com FFmpeg | Dados de teste usados nas capturas. As ilustrações não fazem parte da aplicação. |

O mapa ambiente e os modelos são gerados em runtime, então não há GLB para compactar. A distribuição depende dos chunks JS já minimizados pelo Next.js. A experiência usa a direção artística e os padrões de interação como referências qualitativas. [Lusion](https://lusion.co/) · [Bruno Simon](https://bruno-simon.com/) · [Awwwards](https://www.awwwards.com/sites/bruno-simon-portfolio) · [Demonstrações do Three.js](https://threejs.org/examples/) · [Licença do Three.js](https://github.com/mrdoob/three.js/blob/r179/LICENSE)

## Verificações reproduzíveis

```sh
yarn test:christmas
yarn tsc --noEmit --incremental false
yarn eslint . --ignore-pattern '.next/**'
yarn build
```

Para executar a suíte de navegador, inicie uma cópia local da aplicação com `NEXT_PUBLIC_API_BASE_URL=http://mural-fixture.test`. O teste intercepta esse domínio e usa dados sintéticos. Aponte `MURAL_PLAYWRIGHT_MODULE` para o Playwright Core instalado, `CHROME_BIN` para seu Chrome e `MURAL_URL` para o servidor local.

```sh
MURAL_PLAYWRIGHT_MODULE=/caminho/para/playwright-core \
CHROME_BIN=/usr/bin/google-chrome \
MURAL_URL=http://127.0.0.1:3000 \
MURAL_TEST_OUTPUT=/tmp/mural-christmas-results \
node tests/christmas/browser.mjs
```

Use `MURAL_BROWSER_TASK=graphics` para medir o tema padrão e cada preset sem repetir os fluxos das rotas existentes. `MURAL_VIEWPORT_WIDTH` e `MURAL_VIEWPORT_HEIGHT` permitem fixar o enquadramento. Use `MURAL_BROWSER_TASK=regression` para os contratos da galeria com a API simulada e `MURAL_BROWSER_TASK=accessibility` para a verificação móvel e sem WebGL2. O Chrome da suíte gráfica é iniciado explicitamente com SwiftShader. Os resultados desse teste caracterizam renderização por software.

## Resultado da validação

| Verificação | Resultado |
|---|---|
| Testes unitários | Cinco casos passaram. Cobrem fuso sazonal, persistência, vento, repulsão com ponteiro parado e convergência do pêndulo. |
| Build de produção | A base e a feature produziram todas as rotas com Next.js 15.2.3 e React 19.0.0. O build local de teste usou fixture para a fonte Inter por causa das falhas de rede. |
| TypeScript | Onze erros preexistentes, com diagnósticos idênticos na comparação da base com a feature. Incluem propriedades de filtros, tipos de ID, referências React e props de diálogo. |
| ESLint | 38 erros e 11 avisos tanto na base quanto na feature. O lint foi executado diretamente com ESLint, ignorando a saída `.next`. |
| Chrome com API simulada | Login, envio do cadastro, pesquisa, ordenação, carregamento de imagens, seleção e carregamento de vídeo, curtida, comentário, upload multipart, perfil, rota de reconhecimento facial, paginação infinita, rolagem após fechar o modal, alternância claro/escuro e desativação sazonal. |
| Chrome e acessibilidade | Navegação móvel em 390 × 844, movimento reduzido, acesso ao Cinema, abertura do presente pelo botão e por raycasting, Escape e fallback simulado sem WebGL2. Nenhum erro de shader ou hidratação observado nas capturas concluídas. |

A revisão de regressão testou o cliente com respostas HTTP interceptadas. As rotas, permissões e a persistência do serviço publicado requerem validação em ambiente integrado. O backend de referência tem limitações preexistentes no cadastro, nas operações de curtida e nas URLs de mídia do detalhe direto. A cena usa o modal do mural, que já consome a lista `Media`. O `package-lock.json` já divergia de `package.json` e as instalações pela rede falharam durante a validação. A cópia temporária foi reconstruída com cache e os pacotes centrais travados, incluindo o SWC 15.2.3. A entrega segue o Yarn Classic do Dockerfile.

## Benchmark local

Chrome 158 headless em Fedora x86-64, AMD Ryzen 7 5700U, viewport de 1280 × 720 e DPR de tela 1. O renderer confirmou **SwiftShader por software**. O Firefox, o Safari e a meta de 60 FPS em GPU física continuam sem medição. Os valores descrevem essa sessão local, com atividade de build e captura em parte da coleta. Eles não são uma projeção para hardware dedicado.

| Cena | FPS | Quadro médio em ms | p95 em ms | Draw calls | Triângulos | Partículas | Primeira métrica em s |
|---|---:|---:|---:|---:|---:|---:|---:|
| Tema padrão | 11,73 | 85,3 | 50,0 | 0 | 0 | 0 | — |
| Natal ambiente Medium | 0,14 | 7.133,0 | 7.133,0 | 29 | 44.552 | 1.320 | — |
| Cinema Low | 0,54 | 1.786,1 | 1.283,2 | 92 | 129.714 | 800 | 34,2 |
| Cinema Medium | 0,32 | 2.989,9 | 3.599,9 | 119 | 295.316 | 2.400 | 16,9 |
| Cinema High | 0,12 | 8.658,0 | 7.333,0 | 211 | 767.941 | 4.400 | 32,6 |
| Cinema Ultra | 0,11 | 9.224,6 | 7.649,8 | 304 | 1.407.312 | 8.200 | 30,7 |
| Cinema Cinematic, amostra isolada | 0,20 | 5.099,8 | 5.099,8 | 304 | 1.814.224 | 14.000 | — |

O p95 descreve apenas os intervalos disponíveis na janela do painel. Ultra e Cinematic têm poucas amostras no SwiftShader. A troca sequencial para Cinematic excedeu o tempo do Playwright. A linha isolada usa o primeiro intervalo ativo de outro processo com o mesmo viewport. As contagens vêm do renderer e incluem as passagens de sombra e pós-processamento. A medição de primeira métrica vai do controle do preset à primeira amostra disponível. Ela inclui criação dos recursos procedurais e custo da automação.

No relatório do Next.js, a primeira carga da página inicial passou de aproximadamente 198 kB para 204 kB. Os dois chunks que contêm o motor e a implementação gráfica totalizaram aproximadamente 87 KiB em gzip. Eles são carregados apenas quando solicitados pelo fluxo sazonal. A cena não contém arquivos externos de textura ou modelo. [Dados brutos](benchmark-swiftshader.json)

## Checklist de entrega

- [x] Galeria principal preservada, com quatro colunas no desktop largo e decoração nas margens.
- [x] Vegetação 3D com tronco, galhos, agulhas, enfeites, estrela e cordão de luzes.
- [x] Vento, deformação de folhagem, pêndulo e força de ponteiro persistente entre eventos.
- [x] Neve em profundidade, reflexos ambientais, sombras, bloom, SSAO e profundidade de campo nos presets pertinentes.
- [x] Presentes reiniciáveis, mensagem da comunidade e publicação real acessível pelo modal.
- [x] Seis presets, ajustes individuais, telemetria opcional e tema totalmente desativável.
- [x] Modo Cinema com Escape, interação por toque, movimento reduzido e fallback.
- [ ] Validar 60 FPS, qualidade visual em GPU física e comportamento com a API de produção.

## Capturas reais

Capturas do Chrome em execução, com conteúdo sintético servido pelo teste HTTP. A captura Cinematic usa o quadro estático para facilitar a inspeção visual. Os JPEGs são cópias comprimidas das capturas PNG.

| Captura | Viewport | Tamanho |
|---|---:|---:|
| [Mural com tema padrão](screenshots/mural-padrao.jpg) | 1280 × 720 | 130 KiB |
| [Galeria natalina em viewport larga](screenshots/mural-natal.jpg) | 1920 × 1000 | 246 KiB |
| [Modo Cinema no preset Cinematic](screenshots/cinema-cinematic.jpg) | 1440 × 900 | 217 KiB |
| [Galeria em viewport móvel](screenshots/mural-mobile.jpg) | 390 × 844 | 51 KiB |
| [Fallback sem WebGL2](screenshots/cinema-fallback.jpg) | 1920 × 1000 | 48 KiB |
