# Ambientação natalina híbrida

A [V3.3 automatiza a temporada e a qualidade gráfica](v3.3.md). O [comparativo do topo](topo.md) documenta a separação da decoração e do cabeçalho. O [relatório da V3.1](v3.1.md) registra o refinamento da árvore. As medições abaixo documentam a V3.

A decoração faz parte da página inicial do Mural UNIR. A guirlanda envolve o cabeçalho. O pinheiro e os presentes ocupam a margem direita a partir de 1680 px, sem diminuir a área da galeria. O canvas e as imagens transparentes ficam em uma camada decorativa que não recebe cliques. O compositor preserva as cores da galeria.

## Executar localmente

Com Node.js 22 e Yarn Classic:

```sh
yarn install --frozen-lockfile
NEXT_PUBLIC_API_BASE_URL=http://localhost:4000 yarn dev
```

Abra `http://localhost:3000/mural`. Ajuste a URL da API ao seu ambiente. A decoração entra automaticamente durante dezembro no fuso de Porto Velho e carrega mesmo com a API indisponível.

- **Fallback** usa imagens WebP estáticas renderizadas pelo Cycles.
- **Lite** usa um loop WebP com transparência, ramos do topo com movimento discreto e flocos CSS.
- **Medium**, **High**, **Ultra** e **Extreme** carregam um GLB cada. Os níveis aumentam a densidade de agulhas, número de ornamentos, sombras e partículas. Ultra e Extreme também carregam mapas de relevo e oclusão, e uma sonda HDR.
- Em telas largas, a seleção pública começa em **Medium** e recua para **Lite** em caso de falha gráfica ou lentidão crítica sustentada. Telas menores usam Lite. Movimento reduzido usa **Fallback**.
- Em telas estreitas a guirlanda permanece disponível. O loop também é suspenso quando a preferência de movimento reduzido está ativa.

## Auditoria da implementação anterior

- A árvore era reconstruída no navegador para cada montagem, inclusive quando ficava fora da região visível. As malhas transitórias de agulhas tinham custo alto de alocação e transferência à GPU.
- O gerador do ambiente de reflexos rodava por contexto. O antigo modo em tela cheia acrescentava piso, HDR sintético, fotografias, efeitos e passes que não serviam à galeria.
- A falha do renderer ocultava toda a decoração na página principal. A criação e o descarte do contexto dependiam do ciclo do componente, com remontagens em mudanças de configuração.
- Vento, pêndulos, projeção do ponteiro e neve já funcionavam de forma independente do modo em tela cheia. Eles foram preservados no motor da galeria.

## Como a V3 distribui o trabalho

1. O Blender constrói ramificações primárias, secundárias e terciárias a partir de uma seed determinística. Um modelo de origem mais denso alimenta a renderização estática e o loop. O mapa tangente de normal é transferido de uma malha de casca de alta resolução para uma superfície UV. Uma segunda passagem grava oclusão ambiente.
2. O exportador produz quatro GLBs de execução. O encoder Meshopt empacota buffers de vértices e índices e confere a decodificação dos atributos. Os atributos `_BRANCHROOT` e `_BRANCHPHASE` são mantidos. Os pontos de suporte de luzes e enfeites usam uma tabela comum.
3. Cycles por CPU e Open Image Denoise renderizam as imagens transparentes. FFmpeg comprime a imagem estática, a guirlanda e o loop. Os mapas de dados usam WebP sem perdas. Uma sonda RGBE pequena contém as luzes de estúdio e é filtrada pelo renderer nos presets avançados.
4. A V3 monta a imagem estática enquanto a GPU inicializa. O loader consulta o manifesto, verifica o formato e baixa só o nível escolhido. Um canvas executa deformação da vegetação, campo de vento, pêndulos, partículas, sombras dinâmicas e halos locais. O cursor parado continua influenciando a cena. A aba oculta interrompe o loop.
5. Ausência de WebGL2, falha do loader, erro de shader e perda de contexto são estados diferentes. O navegador tenta recuperar uma vez após perda de contexto. Enquanto isso exibe o poster. A galeria e seus fluxos são independentes do renderer.

Os GLBs são Meshopt. Foi escolhido WebP para os dois mapas de dados porque o transcoder Basis da versão Three.js instalada adicionaria cerca de 571 KiB antes de comprimir, enquanto os mapas publicados somam cerca de 79 KiB. O servidor não precisa transcodificar nada por visita. [Manual do Cycles](https://docs.blender.org/manual/en/4.5/render/cycles/render_settings/sampling.html) · [Especificação Meshopt](https://github.com/KhronosGroup/glTF/blob/main/extensions/2.0/Vendor/EXT_meshopt_compression/README.md)

## Operação offline

O servidor informado tem Xeon da família E-2300, 32 GB de RAM, HD de 2 TB e GPU integrada. Ainda é preciso confirmar SKU, threads, drivers, limites térmicos, carga e espaço disponível. O job foi testado localmente em Ryzen, em CPU. Para diagnosticar o Xeon, o administrador pode rodar:

```sh
scripts/graphics/diagnose-server.sh
scripts/graphics/diagnose-server.sh --containers
```

O segundo comando também consulta o consumo atual dos containers. Nenhum comando inicia, para ou altera serviços.

### Blender instalado na estação

```sh
yarn install --frozen-lockfile
python3 scripts/graphics/generate-assets.py --smoke --threads 4 \
  --cache /tmp/mural-graphics-test-cache --output /tmp/mural-graphics-test
python3 scripts/graphics/generate-assets.py --threads 4 --samples 64 \
  --resolution 560 --texture-size 256 --frames 12
```

O job precisa de Blender com exportação de atributos glTF, FFmpeg com WebP, Node.js com Meshoptimizer e Python 3.11+. Use 64 a 128 samples para primeiras provas. Suba para 256 a 512 e texturas maiores depois de medir o host. Passe `--no-denoise` para uma comparação controlada. O loop usa resolução e samples menores que o poster.

### Container isolado

```sh
mkdir -p .cache/christmas/release
GRAPHICS_UID="$(id -u)" GRAPHICS_GID="$(id -g)" \
docker compose -f infra/graphics/compose.graphics.yml --profile offline run --rm --build graphics
```

O perfil usa um job por cache e destino, quatro CPUs e threads como ponto de partida, memória e swap limitados a 10 GB, limite de processos, diretórios montados para cache e release, e rede desligada durante a execução. Os limites são configuráveis por `GRAPHICS_CPUS`, `GRAPHICS_THREADS`, `GRAPHICS_MEMORY`, `GRAPHICS_PIDS`, `GRAPHICS_TMP_SIZE`, `GRAPHICS_TIMEOUT` e `GRAPHICS_STAGING_MIB`. O orçamento de staging é verificado ao final de cada etapa, e o tmpfs tem limite imposto pelo Docker. Reserve a execução pesada para uma janela com baixa carga.

### Cache, publicação e rollback

Os estágios de modelos, imagens, loop e baking têm chaves separadas. A execução reutiliza um estágio se a chave e todos os hashes dos resultados conferirem. Se interrompido, o job termina o grupo de processos do comando em execução. Apenas resultados concluídos recebem nome definitivo. O manifesto recebe uma troca atômica depois da cópia dos assets. Os arquivos hashados têm cache de um ano. O manifesto é revalidado.

Para promover o resultado do container, copie os assets hashados aprovados ao diretório `public/christmas`. Preserve os arquivos da versão anterior. Valide e ative o novo manifesto:

```sh
python3 scripts/graphics/restore-manifest.py \
  .cache/christmas/release/christmas/manifest.json public/christmas
```

Antes de promover manualmente, arquive o manifesto ativo. Uma geração direta em `public/christmas` arquiva a versão anterior em `.cache/christmas/previous-manifest.json`. Para rollback, passe o manifesto arquivado ao mesmo comando. Ele confere SHA-256 e tamanho de cada arquivo antes da troca. Em um container Next.js com a pasta pública incorporada à imagem, entregue a alteração no processo normal de publicação administrado da aplicação.

## Assets e licenças

Pinheiro, ramificações, guirlanda, pinhas, frutos, ornamentos, presentes, casca, texturas e sonda HDR são originais e reproduzíveis a partir de `scripts/graphics`. A árvore toma a estrutura de ramificação de abetos como referência. O caminho em `public/christmas/manifest.json` registra tamanho e hash para todos os recursos. Os arquivos de origem densos existem apenas durante a geração. Three.js e Meshoptimizer são MIT. As imagens de comparação do navegador usam a fixture local de testes.

## Validação técnica

```sh
yarn test:christmas
yarn tsc --noEmit --incremental false
yarn eslint . --ignore-pattern '.next/**'
yarn build
```

Os sete testes verificam o fuso e a persistência, a migração de preferências, o vento e pêndulo, a força contínua do ponteiro e a integridade dos GLBs e do manifesto. A comparação com a V2 encontrou os mesmos 11 erros de TypeScript e as mesmas 30 falhas e 11 advertências de ESLint. A V3 produziu as 16 páginas com Next.js 15.2.3. O build na estação usou uma fixture de fonte Inter para dispensar a rede.

No Chrome, com a API interceptada, passaram autenticação, cadastro, pesquisa, filtros, imagens, vídeo, curtida, comentário, upload, perfil, reconhecimento facial, paginação, modais e preservação de rolagem. Passaram também a perda e recuperação simulada do contexto WebGL2 no Medium, a viewport móvel, movimento reduzido, desativação sazonal, fallback sem WebGL2 e página com API devolvendo HTTP 503. O servidor local retornou `no-cache` para o manifesto e `immutable, max-age=31536000` para o GLB.

O teste de navegador requer o Playwright Core e um servidor iniciado com `NEXT_PUBLIC_API_BASE_URL=http://mural-fixture.test`.

```sh
MURAL_URL=http://127.0.0.1:3000 \
MURAL_PLAYWRIGHT_MODULE=/caminho/para/playwright-core \
CHROME_BIN=/usr/bin/google-chrome \
MURAL_BROWSER_TASK=presets \
MURAL_PRESET=Medium \
MURAL_TEST_OUTPUT=/tmp/mural-v3-medium \
node tests/christmas/browser.mjs
```

Use `regression` para os fluxos do mural e `accessibility` para mobile, fallback e API indisponível. Use `v2` apontando para uma instância local da revisão `7d42061` para repetir a comparação. O modo gráfico da suíte utiliza SwiftShader.

Na V3.3, execute `presets` contra um servidor de desenvolvimento iniciado com `NEXT_PUBLIC_CHRISTMAS_DEBUG=true`.

## Benchmark offline

Release publicada de teste com Blender 5.2.4, Cycles por CPU, quatro threads, 64 samples, 560 px, 12 quadros e mapas de 256 px. A estação usou AMD Ryzen 7 5700U. A geração levou 86,95 s, o pico registrado em um subprocesso foi de aproximadamente 867 MiB e o tempo acumulado de CPU dos subprocessos foi de 285,2 s. A release ocupa aproximadamente 8,55 MiB. Um teste reduzido subsequente confirmou quatro etapas reaproveitadas em 0,03 s. O perfil Docker passou na validação de configuração do Compose. O benchmark no Xeon, a execução do container nesse host e a medição térmica estão pendentes. [Dados offline](benchmark-offline-v3.json)

## Benchmark de navegador

Chrome 158 headless, AMD Ryzen 7 5700U, SwiftShader por software, 1920 × 1000 e DPR de tela 1. As execuções usaram builds locais e a mesma fixture. A estação permaneceu em uso, sem isolamento térmico. A comparação de contagens geométricas é mais robusta do que a comparação de taxas nessa condição.

| Versão e preset | FPS | Quadro médio em ms | p95 em ms | Draw calls | Triângulos | Pronto em ms | Assets transferidos em KiB |
|---|---:|---:|---:|---:|---:|---:|---:|
| V3 padrão | 23,55 | 42,5 | 16,8 | 0 | 0 | — | — |
| V2 Medium | 0,98 | 987,5 | 1.383,2 | 88 | 295.248 | — | — |
| V3 Fallback | 17,64 | 56,7 | 286,3 | 0 | 0 | 447 | 161 |
| V3 Lite | 8,61 | 116,1 | 133,3 | 0 | 0 | 385 | 307 |
| V3 Medium | 5,46 | 168,8 | 149,9 | 60 | 76.584 | 7.279 | 968 |
| V3 High | 2,55 | 361,3 | 266,6 | 60 | 98.168 | 8.448 | 1.225 |
| V3 Ultra | 0,95 | 1.040,0 | 666,6 | 60 | 129.908 | 9.863 | 1.846 |
| V3 Extreme | 0,79 | 1.233,3 | 800,0 | 60 | 175.268 | 10.748 | 2.659 |

O Medium reduziu em 74,1% os triângulos nessa medição, de 295.248 para 76.584. Os níveis sem WebGL2 transferiram só imagens e o manifesto. Nos níveis 3D, o tamanho transferido inclui o poster inicial e os recursos observados pelo navegador. A coluna **Pronto** mede do reinício da página ao modo selecionado ficar disponível, incluindo navegação. As contagens de triângulos podem incluir a passagem de sombra do quadro observado. Os resultados não demonstram 60 FPS em GPU física. [Dados do navegador](benchmark-browser-v3.json)

## Capturas

Estas são capturas do aplicativo no Chrome com dados sintéticos da suíte. As imagens de teste não são recursos do site.

| Captura | Dimensões |
|---|---:|
| [Mural padrão](screenshots/original.jpg) | 1920 × 1000 |
| [Ambientação anterior](screenshots/v2.jpg) | 1920 × 1000 |
| [V3 em tema escuro](screenshots/v3-dark.jpg) | 1920 × 1000 |
| [V3 em tema claro](screenshots/v3-light.jpg) | 1920 × 1000 |
| [Árvore, presentes e enfeites](screenshots/v3-tree-detail.jpg) | 352 × 470 |
| [Guirlanda](screenshots/v3-garland-detail.jpg) | 2560 × 61 |
| [Fallback](screenshots/v3-fallback.jpg) | 1920 × 1000 |
| [Lite](screenshots/v3-lite.jpg) | 1920 × 1000 |
| [High](screenshots/v3-high.jpg) | 1920 × 1000 |
| [Ultra](screenshots/v3-ultra.jpg) | 1920 × 1000 |
| [Extreme](screenshots/v3-extreme.jpg) | 1920 × 1000 |
| [Sem WebGL2](screenshots/v3-no-webgl2.jpg) | 1920 × 1000 |
| [Mobile](screenshots/v3-mobile.jpg) | 390 × 844 |
| [API indisponível](screenshots/v3-no-api.jpg) | 2560 × 1440 |

## Limitações verificadas

- A versão com WebGL2 usa LODs mais leves do que o modelo usado pelo Cycles. A copa no Medium tem contorno e sombreamento menos densos do que o poster.
- A guirlanda usa uma imagem renderizada e oscilação na camada decorativa. A interação física por vértices se aplica à árvore no modo WebGL2.
- O modo Lite e as imagens WebP foram verificados no Chrome. Safari e Firefox não foram executados.
- O acesso à API real, a meta de FPS em GPU física, o benchmark no Xeon e a execução do container no servidor seguem para validação do administrador.
