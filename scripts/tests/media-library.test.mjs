// Browser tests for the media library (admin-content page).
//
// The real page and the real Supabase client run in Chromium against an in-memory
// Storage fake. Vite is pointed at a host that does not exist and every other
// external request is aborted, so no real project can be read or written.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright-core";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const appDir = path.join(root, "artifacts/tkd365pro");

const SUPABASE_URL = "https://media-test.supabase.co";
const BUCKET = "federation-documents";
const FOLDER = "media-library";
const PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

const user = {
  id: "00000000-0000-4000-8000-000000000001",
  aud: "authenticated",
  role: "authenticated",
  email: "admin@example.test",
  email_confirmed_at: "2026-01-01T00:00:00Z",
  app_metadata: {},
  user_metadata: {},
  created_at: "2026-01-01T00:00:00Z",
};
const profile = {
  id: user.id,
  email: user.email,
  full_name: "Admin Test",
  role: "federation",
  is_active: true,
  is_admin: true,
  is_super_admin: true,
  profile_completed_at: "2026-01-01T00:00:00Z",
};

let server;
let browser;
let cacheDir;
let appUrl;

before(async () => {
  // Process variables take priority over any .env file.
  Object.assign(process.env, {
    PORT: "5199", // required by vite.config; the server options below pick a free port
    BASE_PATH: "/",
    VITE_SUPABASE_URL: SUPABASE_URL,
    VITE_SUPABASE_ANON_KEY: "test-anon-key",
  });

  const vitePath = createRequire(path.join(appDir, "package.json")).resolve("vite");
  const { createServer } = await import(pathToFileURL(vitePath).href);
  // A private cache keeps this server from disturbing the running preview.
  cacheDir = await mkdtemp(path.join(tmpdir(), "media-library-vite-"));
  server = await createServer({
    configFile: path.join(appDir, "vite.config.ts"),
    cacheDir,
    logLevel: "error",
    server: { host: "127.0.0.1", port: 0, strictPort: false, hmr: false },
  });
  await server.listen();
  appUrl = `http://localhost:${server.httpServer.address().port}`;

  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || execFileSync("which", ["chromium"], { encoding: "utf8" }).trim(),
  });
}, { timeout: 120_000 });

after(async () => {
  await browser?.close();
  await server?.close();
  if (cacheDir) await rm(cacheDir, { recursive: true, force: true });
});

/** In-memory stand-in for the Supabase Storage endpoints the library uses. */
function createStorage(names = []) {
  const objects = new Map();
  let clock = Date.parse("2026-06-01T00:00:00Z");
  const put = (key, body, mimetype) => {
    const at = new Date((clock += 1000)).toISOString();
    objects.set(key, { body, mimetype, at });
  };
  for (const name of names) put(`${FOLDER}/${name}`, PNG, "image/png");
  return { objects, put, fail: { list: null, sign: null, upload: null, remove: null } };
}

function parseUpload(request) {
  const body = request.postDataBuffer();
  const boundary = request.headers()["content-type"].split("boundary=")[1];
  let start = body.indexOf("\r\n\r\n", body.indexOf("filename=")) + 4;
  const end = body.indexOf(`\r\n--${boundary}`, start);
  const headers = body.subarray(0, start).toString();
  return {
    body: Buffer.from(body.subarray(start, end)),
    mimetype: /filename=[^\r\n]*\r\nContent-Type: ([^\r\n]+)/i.exec(headers)?.[1],
  };
}

async function handleSupabase(route, storage) {
  const request = route.request();
  const method = request.method();
  const url = new URL(request.url());
  const pathname = decodeURIComponent(url.pathname);
  const cors = {
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "*",
    "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
  };
  const json = (data, status = 200) =>
    route.fulfill({ status, headers: cors, contentType: "application/json", body: JSON.stringify(data) });
  const storageError = (message) => json({ statusCode: "500", error: "Internal", message }, 500);

  if (method === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
  if (pathname === "/auth/v1/user") return json(user);
  if (pathname === "/rest/v1/user_profiles") {
    return json(request.headers().accept?.includes("pgrst.object") ? profile : [profile]);
  }
  if (pathname === "/rest/v1/rpc/get_my_organizer_access") return json({});

  if (method === "POST" && pathname === `/storage/v1/object/list/${BUCKET}`) {
    if (storage.fail.list) return storageError(storage.fail.list);
    const { prefix, limit = 100, offset = 0 } = request.postDataJSON();
    const entries = [...storage.objects]
      .filter(([key]) => key.startsWith(`${prefix}/`))
      .sort(([, a], [, b]) => b.at.localeCompare(a.at))
      .map(([key, object]) => ({
        id: key,
        name: key.slice(prefix.length + 1),
        created_at: object.at,
        updated_at: object.at,
        metadata: { mimetype: object.mimetype, size: object.body.length },
      }));
    return json(entries.slice(offset, offset + limit));
  }

  const signPrefix = `/storage/v1/object/sign/${BUCKET}/`;
  if (pathname.startsWith(signPrefix)) {
    const key = pathname.slice(signPrefix.length);
    if (method === "POST") {
      if (storage.fail.sign) return storageError(storage.fail.sign);
      if (!storage.objects.has(key)) return storageError("Object not found");
      return json({ signedURL: `/object/sign/${BUCKET}/${key}?token=test` });
    }
    const object = storage.objects.get(key);
    if (!object) return json({ message: "Object not found" }, 404);
    return route.fulfill({ headers: cors, contentType: object.mimetype, body: object.body });
  }

  const objectPrefix = `/storage/v1/object/${BUCKET}/`;
  if (method === "POST" && pathname.startsWith(objectPrefix)) {
    if (storage.fail.upload) return storageError(storage.fail.upload);
    const key = pathname.slice(objectPrefix.length);
    const { body, mimetype } = parseUpload(request);
    storage.put(key, body, mimetype);
    return json({ Key: `${BUCKET}/${key}`, Id: key });
  }
  if (method === "DELETE" && pathname === `/storage/v1/object/${BUCKET}`) {
    if (storage.fail.remove) return storageError(storage.fail.remove);
    const { prefixes } = request.postDataJSON();
    const removed = prefixes.filter((key) => storage.objects.delete(key));
    return json(removed.map((name) => ({ name })));
  }

  // Unrelated page data (content list, header widgets) is empty.
  if (pathname.startsWith("/rest/v1/")) return json([]);
  return json({ message: `Unexpected request: ${method} ${pathname}` }, 404);
}

async function withLibrary(storage, run) {
  const context = await browser.newContext({ serviceWorkers: "block" });
  try {
    context.setDefaultTimeout(30_000);
    const session = {
      access_token: "test-access-token",
      refresh_token: "test-refresh-token",
      token_type: "bearer",
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
      user,
    };
    await context.addCookies([
      {
        name: `sb-${new URL(SUPABASE_URL).hostname.split(".")[0]}-auth-token`,
        value: encodeURIComponent(JSON.stringify(session)),
        url: appUrl,
      },
    ]);
    await context.route("**/*", (route) => {
      const url = route.request().url();
      if (url.startsWith(`${SUPABASE_URL}/`)) return handleSupabase(route, storage);
      if (url.startsWith(`${appUrl}/`)) return route.continue();
      return route.abort();
    });
    await context.routeWebSocket(/media-test\.supabase\.co/, () => {});

    const page = await context.newPage();
    await page.goto(`${appUrl}/admin-content`);
    await openLibrary(page);
    await run(page);
  } finally {
    await context.close();
  }
}

async function openLibrary(page) {
  await page.getByRole("button", { name: "Médiathèque" }).click();
  await page.getByRole("heading", { name: "Médiathèque" }).waitFor();
  await page.getByText("Chargement des fichiers…").first().waitFor({ state: "detached" });
}

const emptyMessage = (page) => page.getByText("Aucun média disponible.");
const card = (page, name) => page.getByRole("button", { name: `Supprimer ${name}`, exact: true });
const thumbnail = (page, name) => page.getByRole("img", { name, exact: true });
const loadErrorAlert = (page) => page.getByRole("alert").filter({ hasText: "Impossible de charger la médiathèque." });
// The text inside the visible toast; the screen-reader announcer repeats it elsewhere.
const toast = (page, text) =>
  page.getByRole("button", { name: "Fermer la notification" }).locator("..").getByText(text);

/** The thumbnail must really load, not merely carry a src attribute. */
async function assertThumbnailLoads(page, name) {
  const image = thumbnail(page, name);
  await image.waitFor();
  assert.ok((await image.getAttribute("src")).startsWith(`${SUPABASE_URL}/storage/v1/object/sign/`));
  await image.evaluate((element) => element.decode());
}

async function upload(page, name) {
  await page.getByLabel("Choisir un fichier à importer").setInputFiles({ name, mimeType: "image/png", buffer: PNG });
}

test("a successful listing shows every stored file with a signed preview", { timeout: 120_000 }, async () => {
  await withLibrary(createStorage(["podium.png", "tatami.png"]), async (page) => {
    await page.getByText("2 fichier(s) disponible(s)").waitFor();
    await assertThumbnailLoads(page, "podium.png");
    await assertThumbnailLoads(page, "tatami.png");
    assert.equal(await loadErrorAlert(page).count(), 0);
    assert.equal(await emptyMessage(page).count(), 0);
  });
});

test("an empty library shows the empty state and no error", { timeout: 60_000 }, async () => {
  await withLibrary(createStorage(), async (page) => {
    await emptyMessage(page).waitFor();
    assert.equal(await loadErrorAlert(page).count(), 0);
  });
});

for (const [operation, label] of [["list", "storage listing"], ["sign", "signed preview URL"]]) {
  test(`a ${label} failure shows a loading error, not an empty library, and retry recovers`, { timeout: 60_000 }, async () => {
    const storage = createStorage(["podium.png"]);
    storage.fail[operation] = `Panne simulée (${operation})`;
    await withLibrary(storage, async (page) => {
      await loadErrorAlert(page).getByText(`Panne simulée (${operation})`).waitFor();
      assert.equal(await emptyMessage(page).count(), 0);
      assert.equal(await card(page, "podium.png").count(), 0);

      storage.fail[operation] = null;
      await page.getByRole("button", { name: "Réessayer" }).click();
      await assertThumbnailLoads(page, "podium.png");
      assert.equal(await loadErrorAlert(page).count(), 0);
    });
  });
}

test("an uploaded file is stored and still listed after a page reload", { timeout: 60_000 }, async () => {
  const storage = createStorage();
  await withLibrary(storage, async (page) => {
    await upload(page, "affiche finale.png");
    await toast(page, "Fichier ajouté à la médiathèque.").waitFor();

    assert.equal(storage.objects.size, 1);
    const [[key, object]] = storage.objects;
    assert.match(key, /^media-library\/.+-affiche_finale\.png$/);
    assert.deepEqual(object.body, PNG);
    assert.equal(object.mimetype, "image/png");

    await page.reload();
    await openLibrary(page);
    await assertThumbnailLoads(page, key.slice(FOLDER.length + 1));
  });
});

test("a failed upload reports the error and stores nothing", { timeout: 60_000 }, async () => {
  const storage = createStorage();
  storage.fail.upload = "Import refusé (test)";
  await withLibrary(storage, async (page) => {
    await upload(page, "affiche.png");
    await toast(page, "Import refusé (test)").waitFor();
    assert.equal(storage.objects.size, 0);
    assert.equal(await page.getByText("Fichier ajouté à la médiathèque.").count(), 0);
  });
});

test("deleting a file removes the stored object, also after reload", { timeout: 60_000 }, async () => {
  const storage = createStorage(["podium.png", "tatami.png"]);
  await withLibrary(storage, async (page) => {
    page.on("dialog", (dialog) => dialog.accept());
    await card(page, "podium.png").click();
    await toast(page, "Fichier supprimé de la médiathèque.").waitFor();
    assert.deepEqual([...storage.objects.keys()], [`${FOLDER}/tatami.png`]);

    await page.reload();
    await openLibrary(page);
    await card(page, "tatami.png").waitFor();
    assert.equal(await card(page, "podium.png").count(), 0);
  });
});

test("a failed delete reports the error and keeps the file", { timeout: 60_000 }, async () => {
  const storage = createStorage(["podium.png"]);
  storage.fail.remove = "Suppression refusée (test)";
  await withLibrary(storage, async (page) => {
    page.on("dialog", (dialog) => dialog.accept());
    await card(page, "podium.png").click();
    await toast(page, "Suppression refusée (test)").waitFor();
    assert.equal(storage.objects.size, 1);
    assert.equal(await card(page, "podium.png").count(), 1);
    assert.equal(await page.getByText("Fichier supprimé de la médiathèque.").count(), 0);
  });
});
