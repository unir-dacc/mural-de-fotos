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
const onlySnow = process.env.MURAL_BROWSER_TASK === "snow";
const onlyGlobe = process.env.MURAL_BROWSER_TASK === "globe";
const onlyGraphics = process.env.MURAL_BROWSER_TASK === "graphics";
const onlyRegression = process.env.MURAL_BROWSER_TASK === "regression";
const onlyPresets = process.env.MURAL_BROWSER_TASK === "presets";
const selectedPresets = process.env.MURAL_PRESET?.split(",") || ["Fallback", "Lite", "Medium", "High", "Ultra", "Extreme"];
const still = process.env.MURAL_STILL === "1";
const compareV2 = process.env.MURAL_BROWSER_TASK === "v2";
const onlyAccessibility = process.env.MURAL_BROWSER_TASK === "accessibility";
const onlyHeader = process.env.MURAL_BROWSER_TASK === "header";
const onlyAutomatic = process.env.MURAL_BROWSER_TASK === "automatic";
const legacyHeader = process.env.MURAL_LEGACY_HEADER === "1";
const legacy = compareV2 || process.env.MURAL_LEGACY_GARLAND === "1";
const december = new Date("2026-12-15T16:00:00Z");
const july = new Date("2026-07-15T16:00:00Z");
const screenshotStyle = ".christmas-meter, nextjs-portal { visibility: hidden; }";
const preferenceKey = "mural-christmas-v1";

await mkdir(output, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN || undefined,
  headless: true,
  args: onlyRegression || onlyHeader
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

const nasaPhotoIds = ["as17-148-22727", "as11-40-5878", "as11-40-5931", "as11-40-5868", "6901250", "as17-145-22162"];
const photoDirectory = process.env.MURAL_SNOW_PHOTOS;
const snowPhotos = onlySnow && photoDirectory
  ? await Promise.all(nasaPhotoIds.map(id => readFile(path.join(photoDirectory, id + ".jpg"))))
  : null;

async function context(options = {}) {
  const browserContext = await browser.newContext({ viewport, deviceScaleFactor: 1, ...options });
  const liked = new Set();
  const withLikes = (post) => ({
    ...post,
    _count: { ...post._count, likes: post._count.likes + Number(liked.has(post.id)) },
  });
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
    if (image) {
      const index = Number(image[1]);
      return route.fulfill(snowPhotos
        ? { body: snowPhotos[index % snowPhotos.length], contentType: "image/jpeg", headers }
        : { body: fixtureImage(index), contentType: "image/svg+xml", headers });
    }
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
      return respond({ data: (url.searchParams.get("limit") === "16" ? [...data, privatePhoto] : data).map(withLikes), meta: { currentPage: 1, lastPage: 1 } });
    }
    if (url.pathname.endsWith("/liked")) return respond(liked.has(url.pathname.split("/")[2]) ? { id: "curtida" } : null);
    if (url.pathname.endsWith("/like")) {
      const id = url.pathname.split("/")[2];
      if (onlyGlobe && id === "foto-4") return respond({}, 503);
      if (method === "DELETE") liked.delete(id);
      else if (method === "POST") liked.add(id);
      else return respond({}, 405);
      return respond({ id: "curtida", userId: user.id });
    }
    if (url.pathname.endsWith("/comments")) return respond(posts[0].comments[0], 201);
    if (url.pathname.startsWith("/posts/")) return respond(withLikes(posts.find(({ id }) => id === url.pathname.split("/")[2]) || posts[0]));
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
  if (legacy) {
    await page.evaluate(([key, prefs]) => localStorage.setItem(key, JSON.stringify(prefs)), [preferenceKey, value]);
    await page.reload();
  } else {
    await page.clock.setFixedTime(value.season === "off" ? july : december);
    await page.emulateMedia({ reducedMotion: value.animate ? "no-preference" : "reduce" });
    await page.reload();
    if (value.preset !== "Auto" && (onlyPresets || onlyGraphics) && value.season !== "off") {
      const debug = page.locator("details.christmas-meter");
      await debug.locator("summary").click();
      await debug.getByLabel("Vento").waitFor();
      await debug.getByLabel("Partículas").waitFor();
      await debug.getByLabel("Diagnóstico GLSL no console").waitFor();
      await debug.getByLabel("Preset").selectOption(value.preset);
      if (!value.animate) await debug.getByLabel("Animação", { exact: true }).uncheck();
    }
  }
  await page.locator(".photo-item").first().waitFor();
}
const artwork = (name) => path.join(output, name + ".png");
const metrics = (page, scope) => page.locator(scope + ' [data-performance]');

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
  const tracker = legacy ? metrics(page, scope) : page.locator("details.christmas-meter [data-performance]");
  await tracker.waitFor({ timeout: 90000 });
  if (still) return JSON.parse(await tracker.getAttribute("data-performance"));
  await page.waitForTimeout(3200);
  const values = [];
  for (let i = 0; i < 3; i++) {
    values.push(JSON.parse(await tracker.getAttribute("data-performance")));
    await page.waitForTimeout(600);
  }
  return { ...values.at(-1), fps: values.reduce((sum, value) => sum + value.fps, 0) / values.length };
}

async function waitForCrown(page) {
  const crown = page.locator(".christmas-crown");
  await crown.waitFor();
  await page.waitForFunction(() => {
    const branches = [...document.querySelectorAll(".christmas-crown-branch")];
    return branches.length === 2 && branches.every((branch) => branch.naturalWidth > 0);
  });
  return crown;
}

async function captureHeader() {
  for (const [name, size] of [["desktop", { width: 1440, height: 900 }], ["mobile", { width: 390, height: 844 }]]) {
    for (const theme of ["dark", "light"]) {
      const mobile = name === "mobile";
      const session = await context({ viewport: size, isMobile: mobile, hasTouch: mobile, colorScheme: theme, reducedMotion: "reduce" });
      const page = await session.newPage();
      observe(page);
      await page.addInitScript(([key, prefs]) => localStorage.setItem(key, JSON.stringify(prefs)),
        [preferenceKey, { ...decorated(), preset: "Lite", monitor: false }]);
      await page.clock.setFixedTime(december);
      assert.equal((await page.goto(home)).status(), 200);
      await page.locator(`html.${theme}[data-season-still]`).waitFor();
      await page.locator(".photo-item").first().waitFor();
      await page.getByRole("link", { name: "Mural UNIR" }).waitFor();
      if (legacyHeader) {
        await page.waitForFunction(() => document.querySelector(".christmas-garland")?.naturalWidth > 0);
      } else {
        const crown = await waitForCrown(page);
        assert.equal(await crown.getAttribute("data-animated"), null);
        assert.equal(await crown.evaluate((element) => getComputedStyle(element).pointerEvents), "none");
        const header = page.locator("header.mural-header");
        assert.equal(await header.locator(".christmas-crown").count(), 0);
        const crownBounds = await crown.boundingBox();
        const headerBounds = await header.boundingBox();
        const leftBranch = await crown.locator(".christmas-crown-branch-left").boundingBox();
        const rightBranch = await crown.locator(".christmas-crown-branch-right").boundingBox();
        assert.ok(crownBounds.y + crownBounds.height <= headerBounds.y);
        assert.ok(leftBranch.x + leftBranch.width > 20 && rightBranch.x < size.width - 20);
        assert.ok(headerBounds.height <= 56);
        assert.notEqual(await header.evaluate((element) => getComputedStyle(element).backdropFilter), "none");
        await page.waitForFunction(() => document.querySelector(".christmas-crown-cord")?.width === innerWidth);
        assert.equal(await button(page, "Gráficos").count(), 0);
      }
      await page.screenshot({ path: artwork(`${name}-${theme}`), clip: { x: 0, y: 0, width: size.width, height: 460 }, style: screenshotStyle });
      if (!legacyHeader) {
        await page.evaluate(() => window.scrollTo(0, 240));
        await page.waitForFunction(() => scrollY > 100 && document.querySelector(".mural-header").getBoundingClientRect().top === 0);
        if (mobile) {
          await button(page, "Abrir menu").click();
          const menu = page.getByRole("navigation", { name: "Navegação do mural" });
          await menu.getByRole("button", { name: "Enviar Foto" }).waitFor();
          await menu.getByRole("button", { name: /Mudar para tema/ }).waitFor();
          const bounds = await menu.boundingBox();
          assert.ok(bounds.y >= 50 && bounds.y <= 56);
          await button(page, "Fechar menu").click();
          await page.setViewportSize({ width: 320, height: 780 });
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
        }
        const navigation = mobile ? page.locator("#mural-mobile-navigation") : page.getByRole("navigation", { name: "Navegação do mural" });
        if (mobile) await button(page, "Abrir menu").click();
        for (const label of ["Sobre", "Criar Conta", "Login"]) await navigation.getByRole("link", { name: label }).waitFor();
        if (!mobile && theme === "dark") {
          await page.evaluate(() => window.scrollTo(0, 0));
          await page.emulateMedia({ reducedMotion: "no-preference" });
          await page.locator(".christmas-crown[data-animated]").waitFor();
          const cord = page.locator(".christmas-crown-cord");
          const resting = await cord.evaluate((canvas) => canvas.toDataURL());
          await page.waitForFunction((image) => document.querySelector(".christmas-crown-cord").toDataURL() !== image, resting);
        }
      }
      await session.close();
    }
  }
  assert.deepEqual(consoleErrors, []);
  console.log("Topo verificado em desktop e mobile, nos temas claro e escuro");
}

async function verifyAutomatic() {
  const session = await context({ colorScheme: "dark" });
  const page = await session.newPage();
  observe(page);
  const assets = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/mural/christmas/")) assets.push(request.url());
  });
  await page.addInitScript((key) => {
    localStorage.setItem(key, JSON.stringify({ season: "on", preset: "Extreme", monitor: true, animate: false }));
    localStorage.setItem("theme", "dark");
    const nativeGetContext = HTMLCanvasElement.prototype.getContext;
    window.christmasWebglAttempts = [];
    HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
      if (kind === "webgl2") {
        window.christmasWebglAttempts.push(this.closest("[data-christmas-preset]")?.dataset.christmasPreset);
        return null;
      }
      return nativeGetContext.call(this, kind, ...args);
    };
  }, preferenceKey);
  await page.clock.setFixedTime(july);
  await page.goto(home);
  await page.waitForFunction((key) => localStorage.getItem(key) === null, preferenceKey);
  assert.deepEqual(assets, []);
  assert.equal(await page.locator(".christmas-crown, .christmas-ambient").count(), 0);
  assert.equal(await page.evaluate(() => localStorage.getItem("theme")), "dark");
  await page.clock.setFixedTime(december);
  await page.reload();
  await waitForCrown(page);
  await page.locator(".photo-item").first().waitFor();
  await page.locator('[data-christmas-mode="lite"]').waitFor({ state: "attached" });
  await page.locator(".christmas-tree-loop").waitFor();
  assert.deepEqual(await page.evaluate(() => window.christmasWebglAttempts), ["Medium"]);
  assert.equal(await page.locator("details.christmas-meter, [data-performance]").count(), 0);
  assert.equal(await button(page, "Gráficos").count(), 0);
  assert.ok(assets.every((asset) => !asset.endsWith(".glb")));
  await session.close();
  assert.deepEqual(consoleErrors, []);
  console.log("Datas, migração, Medium inicial e fallback para Lite verificados");
}

async function runGallery() {
  const desktop = await context({ colorScheme: "dark" });
  const page = await desktop.newPage();
  const modelRequests = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.endsWith(".glb")) modelRequests.push(request.url());
  });
  observe(page);
  page.setDefaultNavigationTimeout(120000);
  page.setDefaultTimeout(45000);
  await page.addInitScript((key) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ season: "off" }));
  }, preferenceKey);
  const start = Date.now();
  if (process.env.MURAL_VERIFY_ROUTES === "1") {
    assert.equal((await page.goto(origin + "/")).status(), 404);
    assert.equal(await page.locator(".christmas-crown").count(), 0);
    assert.equal((await page.goto(home + "/nao-existe")).status(), 404);
    assert.equal(await page.locator(".christmas-crown").count(), 0);
  }
  assert.equal((await page.goto(home, { waitUntil: "domcontentloaded" })).status(), 200);
  await season(page, { ...decorated(), season: "off", monitor: false });
  assert.equal(await page.locator(".christmas-ambient").count(), 0);
  let baseline;
  const benchmark = [];
  if (compareV2) {
    baseline = await measureStandard(page);
    await season(page, { ...decorated(), animate: !still });
    const sample = await measureGraphics(page, ".christmas-ambient");
    benchmark.push({ preset: "Medium", ...sample });
    await page.screenshot({ path: artwork("mural-v2"), style: screenshotStyle });
  }

  if (!compareV2 && !onlyRegression && !onlyAccessibility) {
    baseline = await measureStandard(page);
    console.log("Tema padrão medido");
    await page.screenshot({ path: artwork("mural-padrao"), style: screenshotStyle });

    for (const preset of selectedPresets) {
      const started = performance.now();
      const modelsBefore = modelRequests.length;
      await season(page, { ...decorated(), preset, animate: !still });
      const mode = page.locator("[data-christmas-mode]");
      await mode.waitFor({ state: "attached" });
      const fallback = preset === "Fallback" || preset === "Lite";
      await page.waitForFunction((expected) => document.querySelector("[data-christmas-mode]")?.dataset.christmasMode === expected,
        fallback ? preset.toLowerCase() : "webgl2", { timeout: 45000 });
      if (process.env.MURAL_LEGACY_GARLAND === "1") {
        console.log("Guirlandas na versão anterior, após carregar os assets:", await page.locator(".christmas-garland").count());
      } else {
        const crown = await waitForCrown(page);
        assert.equal(await crown.evaluate((element) => getComputedStyle(element).pointerEvents), "none");
      }
      const ready = performance.now() - started;
      const sample = fallback ? await measureStandard(page) : await measureGraphics(page, ".christmas-ambient");
      const resource = await page.evaluate(() => performance.getEntriesByType("resource")
        .filter((entry) => entry.name.includes("/mural/christmas/"))
        .map((entry) => ({ name: new URL(entry.name).pathname, transferred: entry.transferSize, bytes: entry.encodedBodySize })));
      assert.equal(modelRequests.length > modelsBefore || resource.some(({ name }) => name.endsWith(".glb")), !fallback);
      benchmark.push({ preset, ready, ...sample, resource });
      await writeFile(path.join(output, "benchmark.json"), JSON.stringify({
        chrome: browser.version(), viewport, baseline, modes: benchmark,
      }, null, 2) + "\n");
      await page.screenshot({ path: artwork(preset.toLowerCase()), style: screenshotStyle });
      if (preset === "Extreme" && process.env.MURAL_TREE_DETAIL === "1") {
        await page.setViewportSize({ width: 2560, height: 1100 });
        await page.waitForTimeout(700);
        await page.screenshot({ path: artwork("arvore-detalhe"), clip: { x: 2048, y: 410, width: 512, height: 690 }, style: screenshotStyle });
        await page.locator("header.mural-header").screenshot({ path: artwork("guirlanda-detalhe") });
        await page.setViewportSize(viewport);
      }
      if (preset === "Medium" && process.env.MURAL_TEST_CONTEXT === "1") {
        await page.locator(".christmas-ambient canvas").evaluate((canvas) => {
          const lose = canvas.getContext("webgl2")?.getExtension("WEBGL_lose_context");
          if (!lose) throw new Error("WEBGL_lose_context missing on the test device");
          lose.loseContext();
        });
        await page.locator('[data-graphics-failure="context"]').waitFor({ state: "attached" });
        await page.locator('[data-christmas-mode="webgl2"]').waitFor({ state: "attached" });
        console.log("Recuperação do contexto verificada");
      }
      console.log("Preset verificado:", preset);
    }
    await season(page, { ...decorated(), preset: "Fallback" });
    await page.getByRole("button", { name: "Mudar para tema claro" }).click();
    await page.locator("html.light").waitFor();
    await page.screenshot({ path: artwork("tema-claro"), style: screenshotStyle });
    await page.getByRole("button", { name: "Mudar para tema escuro" }).click();
  }

  if (!compareV2 && !onlyPresets && !onlyGraphics && !onlyAccessibility) {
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
    await season(page, { season: "off" });
    await page.locator(".christmas-ambient").waitFor({ state: "detached" });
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
  if (!compareV2 && !onlyPresets && !onlyRegression) {
    const mobile = await context({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion: "reduce", colorScheme: "light" });
    const mobilePage = await mobile.newPage();
    observe(mobilePage);
    await mobilePage.addInitScript(([key, prefs]) => localStorage.setItem(key, JSON.stringify(prefs)), [preferenceKey, { ...decorated(), monitor: false }]);
    await mobilePage.clock.setFixedTime(december);
    await mobilePage.goto(home);
    await mobilePage.locator('html[data-season-still]').waitFor();
    await mobilePage.locator(".photo-item").first().waitFor();
    const overflow = await mobilePage.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.equal(overflow, 0);
    await mobilePage.screenshot({ path: artwork("mural-mobile"), style: screenshotStyle });
    await button(mobilePage, "Abrir menu").click();
    assert.equal(await button(mobilePage, "Gráficos").count(), 0);
    await button(mobilePage, "Mudar para tema escuro").click();
    await mobilePage.locator("html.dark").waitFor();
    assert.equal(await mobilePage.locator(".christmas-ambient canvas").count(), 0);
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
    await fallbackPage.clock.setFixedTime(december);
    await fallbackPage.goto(home);
    await fallbackPage.locator(".photo-item").first().waitFor();
    await fallbackPage.locator('[data-christmas-mode="fallback"]').waitFor({ state: "attached" });
    await fallbackPage.locator(".christmas-tree-poster").waitFor();
    assert.equal(await fallbackPage.locator(".christmas-ambient canvas").count(), 0);
    await waitForCrown(fallbackPage);
    if (process.env.MURAL_VERIFY_ROUTES === "1") {
      await fallbackPage.route("**/christmas/manifest.json", (route) => route.fulfill({ status: 503 }));
      await fallbackPage.reload();
      await waitForCrown(fallbackPage);
      await fallbackPage.getByRole("link", { name: "Sobre" }).waitFor();
      console.log("Release embarcada e controles do cabeçalho verificados após erro no manifesto");
    }
    await fallbackPage.screenshot({ path: artwork("sem-webgl2"), style: screenshotStyle });
    await fallbackPage.setViewportSize({ width: 2560, height: 1440 });
    await fallbackPage.locator(".christmas-tree-poster").screenshot({ path: artwork("arvore-e-presentes") });
    await fallbackPage.locator(".christmas-crown").screenshot({ path: artwork("guirlanda") });
    await fallbackPage.unroute(apiOrigin + "/**");
    await fallbackPage.route(apiOrigin + "/**", (route) => route.fulfill({ status: 503, headers: { "access-control-allow-origin": "*" } }));
    await fallbackPage.reload();
    await fallbackPage.locator(".christmas-tree-poster").waitFor();
    await fallbackPage.getByText("Nenhuma foto encontrada", { exact: true }).waitFor();
    await fallbackPage.screenshot({ path: artwork("sem-backend"), style: screenshotStyle });
    await fallback.close();
    console.log("Fallback sem WebGL2 verificado");

  }

  const result = {
    chrome: browser.version(), viewport, dpr: 1, baseline,
    modes: benchmark, totalRunMs: Date.now() - start,
    consoleErrors, requestCount: requests.length,
  };
  await writeFile(path.join(output, "benchmark.json"), JSON.stringify(result, null, 2) + "\n");
  assert.deepEqual(consoleErrors, []);
  console.log(JSON.stringify(result, null, 2));
}

try {
  if (onlyHeader) await captureHeader();
  else if (onlyAutomatic) await verifyAutomatic();
  else if (onlyGlobe) await verifyGlobe();
  else if (onlySnow) await verifySnow();
  else await runGallery();
} finally {
  await browser.close();
}

async function verifyGlobe() {
  async function open({ theme, mobile = false, reduced = false, noWebgl = false, month = december, record = false }) {
    const session = await context({
      colorScheme: theme, reducedMotion: reduced ? "reduce" : "no-preference",
      viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 1000 },
      isMobile: mobile, hasTouch: mobile,
      recordVideo: record ? { dir: output, size: { width: 900, height: 625 } } : undefined,
    });
    const page = await session.newPage();
    observe(page);
    page.setDefaultTimeout(20000);
    if (process.env.MURAL_TRACE === "1") page.on("console", (message) => console.log(message.type(), message.text()));
    await page.addInitScript(({ token, noWebgl }) => {
      localStorage.setItem("token", token);
      if (!noWebgl) return;
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
        return kind === "webgl2" ? null : getContext.call(this, kind, ...args);
      };
    }, { token, noWebgl });
    await page.addInitScript((timestamp) => {
      const NativeDate = Date;
      const offset = timestamp - NativeDate.now();
      globalThis.Date = new Proxy(NativeDate, {
        construct(target, args) {
          return new target(...(args.length ? args : [target.now() + offset]));
        },
        get(target, property) {
          return property === "now" ? () => target.now() + offset : Reflect.get(target, property);
        },
      });
    }, month.getTime());
    await page.goto(home);
    await page.locator("html." + theme).waitFor();
    await page.locator(".photo-item").first().waitFor();
    if (month === december) await page.locator('html[data-season="christmas"]').waitFor();
    return { session, page };
  }

  const card = (page, id) => page.locator(".photo-item").filter({ has: page.locator('a[href*="' + id + '"]') });
  const effect = (page) => page.locator("[data-snow-globe]");
  const toggle = (page, id) => card(page, id).getByRole("button");
  async function captureGlobe(page, name) {
    await page.waitForFunction(() => {
      const layer = document.querySelector("[data-snow-globe]");
      const elapsed = layer?.getAnimations()[0]?.currentTime;
      return typeof elapsed === "number" && elapsed >= (layer.dataset.snowGlobe === "still" ? 0 : 370) &&
        parseFloat(getComputedStyle(layer).opacity) > .85;
    });
    await page.screenshot({ path: artwork(name), style: screenshotStyle });
  }
  const { session, page } = await open({ theme: "dark" });
  const first = toggle(page, "foto-1");
  const second = toggle(page, "foto-2");
  assert.equal(await page.locator(".photo-item").count(), 8);
  const sample = page.evaluate(() => new Promise((resolve) => {
    const frames = [];
    let previous = performance.now();
    function tick(now) {
      frames.push(now - previous);
      previous = now;
      if (frames.length < 35) requestAnimationFrame(tick);
      else resolve({ frames: frames.length, averageMs: frames.reduce((a, b) => a + b, 0) / frames.length,
        p95Ms: frames.sort((a, b) => a - b)[33] });
    }
    requestAnimationFrame(tick);
  }));
  await first.click();
  await page.locator('[data-snow-globe="3d"]').waitFor();
  assert.equal(await first.getAttribute("aria-pressed"), "true");
  assert.equal(await first.innerText(), "4");
  assert.equal(await effect(page).evaluate((node) => getComputedStyle(node).pointerEvents), "none");
  await captureGlobe(page, "globo-galeria-escuro");

  await second.click();
  await effect(page).waitFor();
  assert.equal(await effect(page).count(), 1);
  assert.equal(await effect(page).locator("canvas:visible").count(), 1);
  console.log("Frame time com oito publicações (Chromium, SwiftShader):", await sample);
  await effect(page).waitFor({ state: "detached" });
  await first.click();
  await first.getByText("3", { exact: true }).waitFor();
  assert.equal(await effect(page).count(), 0);

  const failed = toggle(page, "foto-4");
  const failedResponse = page.waitForResponse((response) => response.url().endsWith("foto-4/like"));
  await failed.click();
  assert.equal((await failedResponse).status(), 503);
  assert.equal(await failed.innerText(), "3");
  assert.equal(await effect(page).count(), 0);

  await card(page, "foto-2").locator("a").click();
  const modal = page.locator(".mural-photo-modal");
  await modal.getByRole("button", { name: "4 Likes" }).waitFor();
  assert.equal(await effect(page).count(), 0);
  await modal.getByRole("button", { name: "4 Likes" }).click();
  await modal.getByRole("button", { name: "3 Likes" }).waitFor();
  assert.equal(await effect(page).count(), 0);
  await modal.getByRole("button", { name: "3 Likes" }).click();
  await effect(page).waitFor();
  await captureGlobe(page, "globo-modal-escuro");
  await page.goto(home + "/post/foto-3", { waitUntil: "domcontentloaded", timeout: 45000 });
  await page.getByRole("button", { name: "3 Likes" }).click();
  await page.locator('[data-snow-globe="3d"]').waitFor();
  assert.equal(requests.filter(({ path, method }) => path === "/posts/foto-1/like" && method === "POST").length, 1);
  assert.equal(requests.filter(({ path, method }) => path === "/posts/foto-1/like" && method === "DELETE").length, 1);
  await session.close();

  for (const scenario of [
    { theme: "light", mobile: true, noWebgl: true, mode: "2d", name: "globo-mobile-claro" },
    { theme: "light", noWebgl: true, mode: "2d", name: "globo-sem-webgl" },
    { theme: "dark", reduced: true, mode: "still", name: "globo-movimento-reduzido" },
    { theme: "light", month: july },
  ]) {
    const record = scenario.mobile && process.env.MURAL_RECORD_GLOBE === "1";
    const { session, page } = await open({ ...scenario, record });
    const globeAssets = [];
    page.on("request", (request) => {
      if (request.url().includes("/christmas/")) globeAssets.push(request.url());
    });
    if (scenario.mode) {
      await toggle(page, "foto-1").click();
      await toggle(page, "foto-1").getByText("4", { exact: true }).waitFor();
      await page.locator('[data-snow-globe="' + scenario.mode + '"]').waitFor();
      const bounds = await effect(page).boundingBox();
      const viewport = page.viewportSize();
      assert.ok(bounds.x >= 0 && bounds.y >= 0 && bounds.x + bounds.width <= viewport.width + 1);
      assert.ok(bounds.y + bounds.height <= viewport.height + 1);
      await captureGlobe(page, scenario.name);
    } else {
      assert.equal(await toggle(page, "foto-1").count(), 0);
      await card(page, "foto-1").locator("a").click();
      const modal = page.locator(".mural-photo-modal");
      await modal.getByRole("button", { name: "3 Likes" }).click();
      await modal.getByRole("button", { name: "4 Likes" }).waitFor();
      assert.equal(await effect(page).count(), 0);
      assert.deepEqual(globeAssets, []);
    }
    const video = page.video();
    if (video) await effect(page).waitFor({ state: "detached" });
    await session.close();
    if (video) {
      await video.saveAs(path.join(output, "globo-mobile.webm"));
      await video.delete();
    }
  }
  assert.deepEqual(consoleErrors, []);
  console.log("Globo validado na galeria, modal e página individual, com rejeição, remoção, fallback, movimento reduzido e fora de dezembro.");
}

async function verifySnow() {
  const baseline = process.env.MURAL_SNOW_BASELINE === "1";
  const measurements = [];
  const desktop = { width: 1920, height: 1000 };
  const mobile = { width: 390, height: 844 };

  async function open({ theme, small = false, noWebgl = false, reduced = false, video = false }) {
    const session = await context({
      viewport: small ? mobile : desktop, colorScheme: theme,
      isMobile: small, hasTouch: small, reducedMotion: reduced ? "reduce" : "no-preference",
      recordVideo: video ? { dir: output, size: { width: 390, height: 844 } } : undefined,
    });
    const page = await session.newPage();
    observe(page);
    page.setDefaultTimeout(35000);
    if (noWebgl) {
      await page.addInitScript(() => {
        const original = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
          return kind === "webgl2" ? null : original.call(this, kind, ...args);
        };
      });
    }
    await page.clock.setFixedTime(december);
    await page.goto(home, { waitUntil: "domcontentloaded", timeout: 90000 });
    await page.locator("html." + theme + '[data-season="christmas"]').waitFor();
    await page.waitForFunction(() => [...document.querySelectorAll(".photo-item img")].slice(0, 4)
      .filter(img => img.naturalWidth > 0).length >= 3);
    return { page, session };
  }

  for (const theme of ["dark", "light"]) {
    const { page, session } = await open({ theme });
    const debug = page.locator("details.christmas-meter");
    await debug.locator("summary").click();
    if (process.env.MURAL_SNOW_TRACE === "1") {
      page.on("console", (message) => console.log(message.type(), message.text()));
      await debug.getByLabel("Diagnóstico GLSL no console").check();
    }
    const preset = debug.getByLabel("Preset");
    for (const quality of theme === "dark" ? ["Medium", "High"] : ["Medium"]) {
      await preset.selectOption(quality);
      await page.locator('[data-christmas-mode="webgl2"]').waitFor({ state: "attached" }).catch(async (error) => {
        console.error(await page.locator(".christmas-ambient").evaluate((node) =>
          [...node.querySelectorAll("[data-christmas-mode]")].map(element => ({ ...element.dataset }))), consoleErrors);
        throw error;
      });
      await page.waitForFunction((name) => {
        const data = document.querySelector("[data-performance]")?.getAttribute("data-performance");
        return data && JSON.parse(data).preset === name;
      }, quality, { timeout: 90000 });
      const sample = JSON.parse(await debug.locator("[data-performance]").getAttribute("data-performance"));
      measurements.push({ theme, ...sample });
      assert.equal(sample.particles, baseline ? (quality === "Medium" ? 1536 : 2816) : (quality === "Medium" ? 2765 : 5069));
      if (quality === "Medium") {
        await page.mouse.move(28, 500);
        await page.screenshot({ path: artwork("desktop-" + theme), style: screenshotStyle });
        await page.locator(".photo-item > a").first().click();
        const modal = page.locator(".mural-photo-modal");
        await modal.locator("img").first().waitFor();
        await modal.locator(":scope > div").first().evaluate(async (panel) => {
          await Promise.allSettled(panel.getAnimations().map(animation => animation.finished));
          await Promise.allSettled([...panel.querySelectorAll("img")].map(image => image.decode()));
        });
        await page.screenshot({ path: artwork("modal-" + theme), style: screenshotStyle });
        await page.keyboard.press("Escape");
        await modal.waitFor({ state: "detached" });
        assert.equal(await page.locator(".photo-item").count(), 8);
        await page.mouse.wheel(0, 660);
        await page.waitForFunction(() => scrollY > 100);
        await page.screenshot({ path: artwork("scroll-" + theme), style: screenshotStyle });
        await page.evaluate(() => scrollTo(0, 0));
      }
    }
    await session.close();
    await writeFile(path.join(output, "snow-metrics.json"), JSON.stringify({ chrome: browser.version(), desktop, measurements }, null, 2));
  }

  for (const scenario of [
    { name: "mobile", theme: "light", small: true, video: process.env.MURAL_RECORD_SNOW === "1" },
    { name: "no-webgl", theme: "dark", noWebgl: true },
    { name: "reduced", theme: "dark", reduced: true },
  ]) {
    const { page, session } = await open(scenario);
    const lite = page.locator(".christmas-snow-lite");
    if (scenario.reduced) {
      await page.locator('[data-christmas-mode="fallback"]').waitFor({ state: "attached" });
      assert.equal(await lite.count(), 0);
    } else {
      await page.locator('[data-christmas-mode="lite"]').waitFor({ state: "attached" });
      if (!baseline) {
        await lite.waitFor();
        const maskSample = await lite.evaluate((node) => {
          const rect = document.querySelector(".photo-item").getBoundingClientRect();
          const ctx = node.getContext("2d");
          const scale = node.width / node.clientWidth;
          const image = ctx.getImageData(Math.round(rect.left * scale) + 5, Math.round(rect.top * scale) + 5,
            Math.round(rect.width * scale) - 10, Math.round(rect.height * scale) - 10);
          return image.data.some((value, i) => i % 4 === 3 && value > 0);
        });
        assert.equal(maskSample, false, "Canvas snow must not tint the photo");
        const count = Number(await lite.getAttribute("data-snow-particles"));
        const frame = await measureStandard(page);
        measurements.push({ mode: scenario.name, particles: count, fps: frame.fps, frameTime: frame.frameTime, p95: frame.p95,
          calls: null, renderer: "Canvas 2D" });
      }
    }
    await page.screenshot({ path: artwork(scenario.name), style: screenshotStyle });
    const video = page.video();
    if (video) {
      await page.waitForTimeout(1500);
      await page.mouse.wheel(0, 730);
      await page.waitForTimeout(1600);
    }
    await session.close();
    if (video) {
      await video.saveAs(path.join(output, "snow-mobile.webm"));
      await video.delete();
    }
  }
  assert.deepEqual(consoleErrors, []);
  await writeFile(path.join(output, "snow-metrics.json"), JSON.stringify({ chrome: browser.version(), desktop, measurements }, null, 2));
}
