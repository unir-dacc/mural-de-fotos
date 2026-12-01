import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.MURAL_PLAYWRIGHT_MODULE || "playwright-core");
const origin = process.env.MURAL_URL || "http://127.0.0.1:3471";
const output = process.env.MURAL_TEST_OUTPUT || "/tmp/mural-christmas-results";
const apiOrigin = "http://mural-fixture.test";
const viewport = {
  width: Number(process.env.MURAL_VIEWPORT_WIDTH || 1920),
  height: Number(process.env.MURAL_VIEWPORT_HEIGHT || 1000),
};
const onlyGraphics = process.env.MURAL_BROWSER_TASK === "graphics";
const onlyRegression = process.env.MURAL_BROWSER_TASK === "regression";
const onlyAccessibility = process.env.MURAL_BROWSER_TASK === "accessibility";
const screenshotStyle = ".christmas-meter, nextjs-portal { visibility: hidden; }";
const preferenceKey = "mural-christmas-v1";

await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN || undefined,
  headless: true,
  args: onlyRegression
    ? ["--no-sandbox", "--disable-webgl"]
    : ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
const consoleErrors = [];
const requests = [];
let pagination = false;
const videoFixture = await readFile(new URL("./video-fixture.mp4", import.meta.url));
const user = { id: "student-test", name: "Estudante de teste", email: "estudante@example.test" };
const titles = ["Luz no campus", "Caminho ao entardecer", "Céu de dezembro", "Horizonte da UNIR", "Laboratório e projetos", "Memórias do semestre", "Vista da floresta", "Encontro no campus"];
const posts = titles.map((caption, index) => ({
  id: "foto-" + (index + 1), caption, public: true, user, userId: user.id,
  createdAt: "2026-12-01T13:05:00.000Z", updatedAt: "2026-12-01T13:05:00.000Z",
  _count: { likes: 3, comments: 1, Media: index === 0 ? 2 : 1 },
  Media: [{ id: "media-" + index, order: 1, imageUrl: apiOrigin + "/images/" + index + ".svg", isVideo: false }],
}));
posts[0].Media.push({ id: "video-0", order: 2, imageUrl: apiOrigin + "/test-video.mp4", isVideo: true });
posts[0].comments = [{ id: "comentario-1", content: "Comentário de teste", user, createdAt: posts[0].createdAt }];
const privatePhoto = { ...posts[0], id: "foto-privada", caption: "Publicação privada de teste", public: false };
const token = "a." + Buffer.from(JSON.stringify({ sub: user.id, email: user.email, exp: 2400000000 })).toString("base64url") + ".test";

function fixtureImage(index) {
  const width = index % 3 === 0 ? 720 : 560;
  const height = index % 3 === 1 ? 670 : 470;
  const sky = ["#f4ba87", "#8095a6", "#ebc587", "#c1aaaa", "#a0a694", "#8785a1", "#e3a27c", "#799eac"][index % titles.length];
  const peaks = Array.from({ length: 5 }, (_, i) => {
    const y = height * (.43 + i * .075);
    return `<path opacity="${.54 + i * .1}" fill="${["#875e51","#4f6557","#3c6154","#344a43","#253c35"][i]}" d="M0,${y + 14} Q${width * .15},${y - 55 + index * 2} ${width * .43},${y + 8} T${width},${y - 30}V${height}H0Z"/>`;
  }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="${sky}"/><stop offset="1" stop-color="#e7ccaa"/></linearGradient>
    <filter id="grain"><feTurbulence baseFrequency=".7" numOctaves="3" seed="${index + 3}"/></filter></defs>
    <rect width="100%" height="100%" fill="url(#sky)"/><circle fill="#ffe8ba" cx="${width * (.24 + index * .047)}" cy="${height * .24}" r="${24 + index}"/>
    ${peaks}<rect width="100%" height="100%" opacity=".17" filter="url(#grain)"/></svg>`;
}

async function context(options = {}) {
  const browserContext = await browser.newContext({ viewport, deviceScaleFactor: 1, ...options });
  await browserContext.route(apiOrigin + "/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const method = request.method();
    requests.push({ path: url.pathname, search: url.search, method });
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "authorization,content-type",
      "access-control-allow-methods": "GET,POST,PATCH,DELETE,OPTIONS",
    };
    const respond = (json, status = 200) => route.fulfill({ json, status, headers });
    if (method === "OPTIONS") return route.fulfill({ status: 204, headers });
    const image = /^\/images\/(\d+)\.svg$/.exec(url.pathname);
    if (image) return route.fulfill({ body: fixtureImage(Number(image[1])), contentType: "image/svg+xml", headers });
    if (url.pathname === "/test-video.mp4") return route.fulfill({ body: videoFixture, contentType: "video/mp4", headers });
    if (url.pathname === "/auths/login") return respond({ accessToken: token });
    if (url.pathname === "/users" && method === "POST") return respond({}, 201);
    if (url.pathname === "/users") return respond({ data: [user], meta: { currentPage: 1, lastPage: 1 } });
    if (url.pathname.startsWith("/users/")) return respond({ ...user, likes: [], comments: [] });
    if (url.pathname === "/labeling") return respond({ data: [], meta: { currentPage: 1, lastPage: 1 } });
    if (url.pathname === "/posts" && method === "POST") return respond({ id: "enviado" }, 201);
    if (url.pathname === "/posts") {
      const term = url.searchParams.get("search");
      const data = term ? posts.filter(({ caption }) => caption.toLowerCase().includes(term.toLowerCase())) : posts;
      if (pagination && !term && url.searchParams.get("limit") === "24") {
        const page = Number(url.searchParams.get("page"));
        return respond({
          data: page === 2 ? posts.map((post) => ({ ...post, id: post.id + "-page-2" })) : data,
          meta: { currentPage: page, lastPage: 2 },
        });
      }
      return respond({ data: url.searchParams.get("limit") === "16" ? [...data, privatePhoto] : data, meta: { currentPage: 1, lastPage: 1 } });
    }
    if (url.pathname.endsWith("/liked")) return respond(null);
    if (url.pathname.endsWith("/like")) return respond({ id: "curtida", userId: user.id });
    if (url.pathname.endsWith("/comments")) return respond(posts[0].comments[0], 201);
    if (url.pathname.startsWith("/posts/")) return respond(posts.find(({ id }) => id === url.pathname.split("/")[2]) || posts[0]);
    return respond({}, 404);
  });
  return browserContext;
}

function observe(page) {
  page.on("pageerror", (error) => consoleErrors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && /THREE\.WebGLProgram|Shader Error|GL_INVALID|hydration/i.test(message.text())) consoleErrors.push(message.text());
  });
}

const button = (page, name) => page.getByRole("button", { name, exact: true });
const home = origin + "/mural";
const decorated = () => ({ season: "on", preset: "Medium", animate: true, monitor: true, overrides: {} });
async function season(page, value) {
  await page.evaluate(([key, prefs]) => localStorage.setItem(key, JSON.stringify(prefs)), [preferenceKey, value]);
  await page.reload();
  await page.locator(".photo-item").first().waitFor();
}
const artwork = (name) => path.join(output, name + ".png");
const metrics = (page, scope) => page.locator(scope + ' [data-testid="christmas-performance"]');

async function measureStandard(page) {
  return page.evaluate(() => new Promise((resolve) => {
    const times = [];
    let previous = performance.now();
    function tick(now) {
      times.push(now - previous);
      previous = now;
      if (times.length < 80) requestAnimationFrame(tick);
      else {
        times.sort((a, b) => a - b);
        const ms = times.reduce((sum, next) => sum + next, 0) / times.length;
        resolve({ fps: 1000 / ms, frameTime: ms, p95: times[Math.floor(.95 * (times.length - 1))], calls: 0, triangles: 0, particles: 0 });
      }
    }
    requestAnimationFrame(tick);
  }));
}

async function measureGraphics(page, scope) {
  const tracker = metrics(page, scope);
  await tracker.waitFor({ timeout: 90000 });
  await page.waitForTimeout(3200);
  const values = [];
  for (let i = 0; i < 3; i++) {
    values.push(JSON.parse(await tracker.getAttribute("data-performance")));
    await page.waitForTimeout(600);
  }
  return { ...values.at(-1), fps: values.reduce((sum, value) => sum + value.fps, 0) / values.length };
}

try {
  const desktop = await context({ colorScheme: "dark" });
  const page = await desktop.newPage();
  observe(page);
  page.setDefaultNavigationTimeout(120000);
  page.setDefaultTimeout(45000);
  await page.addInitScript((key) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ season: "off" }));
  }, preferenceKey);
  const start = Date.now();
  await page.goto(home, { waitUntil: "domcontentloaded" });
  await season(page, { ...decorated(), season: "off", monitor: false });
  assert.equal(await page.locator("[data-christmas-canvas]").count(), 0);
  let baseline;
  let ambient;
  const benchmark = [];
  if (!onlyRegression && !onlyAccessibility) {
    baseline = await measureStandard(page);
    console.log("Tema padrão medido");
    await page.screenshot({ path: artwork("mural-padrao"), style: screenshotStyle });

    await button(page, "Preferências da temporada").click();
    await page.getByLabel("Tema sazonal").selectOption("on");
    await page.getByLabel("Exibir métricas gráficas").check();
    await button(page, "Aplicar").click();
    await page.locator('html[data-season="christmas"]').waitFor();
    await page.locator('.christmas-ambient canvas').waitFor();
    ambient = await measureGraphics(page, ".christmas-ambient");
    console.log("Cena ambiente medida");
    await page.evaluate(() => dispatchEvent(new Event("blur")));
    await page.screenshot({ path: artwork("mural-natal"), style: screenshotStyle });

    await button(page, "Cinema").click();
    const dialog = page.locator("dialog[open]");
    await dialog.waitFor();
    await page.locator("canvas[data-christmas-canvas=cinematic]").waitFor();
    console.log("Cena Cinema aberta");
    assert.equal(await page.locator("[data-christmas-canvas]").count(), 1);
    assert.equal(await dialog.getByText(privatePhoto.caption).count(), 0);
    await dialog.getByRole("button", { name: "Abrir presente" }).click();
    await dialog.getByText(/Feliz Natal/).waitFor();
    await dialog.getByRole("button", { name: "Fechar presente" }).click();
    console.log("Interação com presente verificada");
    await dialog.getByText(/Feliz Natal/).waitFor({ state: "detached" });

    for (const preset of ["Low", "Medium", "High", "Ultra", "Cinematic"]) {
      const settingStart = Date.now();
      await button(page, "Ajustes gráficos").click();
      await dialog.getByLabel("Qualidade gráfica").selectOption(preset);
      await dialog.getByLabel("Exibir métricas gráficas").check();
      await dialog.locator("form").evaluate((form) => form.requestSubmit());
      await page.waitForFunction((expected) => [...document.querySelectorAll("dialog [data-performance]")].some((element) => JSON.parse(element.dataset.performance).preset === expected), preset, { timeout: 90000 });
      const ready = Date.now() - settingStart;
      benchmark.push({ preset, ready, ...(await measureGraphics(page, "dialog")) });
      await writeFile(path.join(output, "benchmark.json"), JSON.stringify({
        chrome: browser.version(), viewport, dpr: 1, baseline, ambient, modes: benchmark,
      }, null, 2) + "\n");
      console.log("Preset medido:", preset);
      if (preset === "Cinematic" || preset === "Medium") {
        await page.screenshot({ path: artwork("cinema-" + preset.toLowerCase()), style: screenshotStyle });
      }
    }
    await dialog.getByRole("link", { name: titles[0], exact: true }).click();
    await page.locator(".mural-photo-modal").waitFor();
    await page.keyboard.press("Escape");
    await button(page, "Cinema").click();
    await dialog.waitFor();
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "detached" });

  }

  if (!onlyGraphics && !onlyAccessibility) {
    await season(page, { ...decorated(), animate: false, monitor: false });
    await page.locator('html[data-season="christmas"][data-season-still]').waitFor();
    await page.getByRole("button", { name: "Mudar para tema claro" }).click();
    await page.locator("html.light").waitFor();
    await page.getByRole("button", { name: "Mudar para tema escuro" }).click();
    await page.locator("html.dark").waitFor();

    const search = page.getByRole("searchbox");
    const searchRequest = page.waitForResponse((response) => response.url().includes("search=horizonte"));
    await search.fill("horizonte");
    await searchRequest;
    await page.waitForFunction(() => document.querySelectorAll(".photo-item").length === 1);
    await search.fill("");
    await page.waitForFunction(() => document.querySelectorAll(".photo-item").length > 3);

    await page.goto(home + "/register");
    await page.locator("#cpf").fill("00000000000");
    await page.locator("#name").fill(user.name);
    await page.locator("#email").fill(user.email);
    await page.locator("#password").fill("media-test");
    await page.locator("#confirmPassword").fill("media-test");
    const register = page.waitForResponse((response) => response.url().endsWith("/users") && response.request().method() === "POST");
    await button(page, "Criar Conta").click();
    assert.equal((await register).status(), 201);
    await page.waitForURL(/\/mural\/?$/);

    await page.goto(home + "/login");
    await page.locator('input[type="email"]').fill(user.email);
    await page.locator('input[type="password"]').fill("media-test");
    const login = page.waitForResponse((response) => response.url().endsWith("/auths/login"));
    await page.locator('form button[type="submit"]').click();
    assert.equal((await login).status(), 200);
    await page.waitForURL(/\/mural\/?$/);
    await button(page, "Mostrar filtros").click();
    await page.locator("#orderBy").click();
    const filtered = page.waitForResponse((response) => response.url().includes("orderBy=likes"));
    await page.getByRole("option", { name: "Curtidas" }).click();
    await filtered;

    await page.locator('.photo-item a[href*="foto-1"]').click();
    const modal = page.locator(".mural-photo-modal");
    await modal.waitFor();
    await button(page, "Próxima mídia").click();
    await modal.locator("video").waitFor();
    await page.waitForFunction(() => document.querySelector(".mural-photo-modal video")?.readyState >= 1);
    await button(page, "Mídia anterior").click();
    let request = page.waitForResponse((response) => response.url().endsWith("/posts/foto-1/like") && response.request().method() === "POST");
    await modal.getByRole("button", { name: "3 Likes", exact: true }).click();
    await request;
    await modal.getByRole("button", { name: "4 Likes", exact: true }).waitFor();
    await modal.getByPlaceholder("Adicione um comentário...").fill("Comentário de teste");
    request = page.waitForResponse((response) => response.url().endsWith("/posts/foto-1/comments") && response.request().method() === "POST");
    await modal.getByRole("button", { name: "Enviar comentário" }).click();
    await request;
    await page.keyboard.press("Escape");
    await modal.waitFor({ state: "detached" });

    await button(page, "Enviar Foto").click();
    await page.getByRole("heading", { name: "Enviar Novas Mídias" }).waitFor();
    await page.locator("#caption").fill("Uma publicação de teste");
    await page.locator("#media").setInputFiles({ name: "foto.svg", mimeType: "image/svg+xml", buffer: Buffer.from(fixtureImage(0)) });
    request = page.waitForResponse((response) => response.url().endsWith("/posts") && response.request().method() === "POST");
    await page.getByRole("button", { name: /Enviar 1 arquivo/ }).click();
    assert.equal((await request).status(), 201);

    await page.goto(home + "/profile");
    await page.getByText("Seu Perfil", { exact: true }).waitFor();
    await page.goto(home + "/detect-faces");
    await page.getByRole("heading", { name: /classificar minha IA/ }).waitFor();
    assert.ok(requests.some(({ path }) => path === "/labeling"));
    await page.goto(home);
    await page.locator(".photo-item").first().waitFor();
    await button(page, "Preferências da temporada").click();
    await page.getByLabel("Tema sazonal").selectOption("off");
    await button(page, "Aplicar").click();
    await page.locator("[data-christmas-canvas]").waitFor({ state: "detached" });
    pagination = true;
    const nextPage = page.waitForResponse((response) =>
      response.url().includes("limit=24") && new URL(response.url()).searchParams.get("page") === "2");
    await page.reload();
    await page.locator(".photo-item").last().scrollIntoViewIfNeeded();
    await nextPage;
    await page.waitForFunction(() => document.querySelectorAll(".photo-item").length > 8);
    const target = page.locator('.photo-item a[href*="foto-8-page-2"]');
    await target.scrollIntoViewIfNeeded();
    const scrollBefore = await page.evaluate(() => scrollY);
    await target.click();
    await page.locator(".mural-photo-modal").waitFor();
    await page.keyboard.press("Escape");
    await page.locator(".mural-photo-modal").waitFor({ state: "detached" });
    assert.ok(Math.abs(await page.evaluate(() => scrollY) - scrollBefore) < 8, "modal preserves gallery scroll");
    pagination = false;
    console.log("Fluxos existentes verificados com a API simulada");
  }

  await desktop.close();
  if (!onlyRegression) {
    const mobile = await context({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce", colorScheme: "light" });
    const mobilePage = await mobile.newPage();
    observe(mobilePage);
    await mobilePage.addInitScript(([key, prefs]) => localStorage.setItem(key, JSON.stringify(prefs)), [preferenceKey, { ...decorated(), monitor: false }]);
    await mobilePage.goto(home);
    await mobilePage.locator('html[data-season-still]').waitFor();
    await mobilePage.locator(".photo-item").first().waitFor();
    const overflow = await mobilePage.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.equal(overflow, 0);
    await mobilePage.screenshot({ path: artwork("mural-mobile"), style: screenshotStyle });
    await button(mobilePage, "Abrir menu").click();
    await button(mobilePage, "Cinema").click();
    await mobilePage.locator("dialog[open]").waitFor();
    await button(mobilePage, "Abrir presente").click();
    await mobilePage.getByText(/Feliz Natal/).waitFor();
    await button(mobilePage, "Sair").click();
    await mobile.close();
    console.log("Modo móvel e movimento reduzido verificados");

    const fallback = await context({ reducedMotion: "reduce" });
    const fallbackPage = await fallback.newPage();
    observe(fallbackPage);
    await fallbackPage.addInitScript(([key, prefs]) => {
      localStorage.setItem(key, JSON.stringify(prefs));
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...parameters) {
        if (kind === "webgl2") return null;
        return getContext.call(this, kind, ...parameters);
      };
    }, [preferenceKey, decorated()]);
    await fallbackPage.goto(home);
    await fallbackPage.locator(".photo-item").first().waitFor();
    await button(fallbackPage, "Cinema").click();
    await fallbackPage.getByText(/WebGL2 indisponível/).waitFor();
    await fallbackPage.getByRole("link", { name: titles[0], exact: true }).waitFor();
    await fallbackPage.screenshot({ path: artwork("cinema-fallback"), style: screenshotStyle });
    await fallback.close();
    console.log("Fallback sem WebGL2 verificado");

  }

  const result = {
    chrome: browser.version(), viewport, dpr: 1, baseline,
    ambient, modes: benchmark, totalRunMs: Date.now() - start,
    consoleErrors, requestCount: requests.length,
  };
  await writeFile(path.join(output, "benchmark.json"), JSON.stringify(result, null, 2) + "\n");
  assert.deepEqual(consoleErrors, []);
  console.log(JSON.stringify(result, null, 2));
} finally {
  await browser.close();
}
