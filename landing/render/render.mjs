// Genera src/assets/3d/*.png a partir de las capturas. Uso: npm run render [escena ...]
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { chromium } from "playwright-core";

const root = resolve(import.meta.dirname, "..");
const TYPES = { js: "text/javascript", png: "image/png" };
const PAGE = `<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script><script type="module" src="/render/estudio.js"></script>`;

const scenes = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
const samples = process.argv.includes("--rapido") ? 6 : 64;
const browser = await chromium.launch({ channel: "chrome", args: ["--ignore-gpu-blocklist"] });
const page = await browser.newPage();
page.on("pageerror", (error) => console.error(error.message));
page.on("console", (message) => ["error", "warning"].includes(message.type()) && console.error(message.text().slice(0, 300)));
await page.route("http://estudio.local/**", async (route) => {
  const { pathname } = new URL(route.request().url());
  if (pathname === "/") return route.fulfill({ contentType: "text/html", body: PAGE });
  try {
    return await route.fulfill({ contentType: TYPES[pathname.split(".").pop()], body: await readFile(join(root, pathname)) });
  } catch {
    return route.fulfill({ status: 404 });
  }
});
await page.goto("http://estudio.local/");
await page.waitForFunction(() => window.ready);
await mkdir(join(root, "src/assets/3d"), { recursive: true });
for (const name of scenes.length ? scenes : ["hero", "hero-pastillas", "cuidador", "inventario", "noche", "paso-1", "paso-2", "paso-3"]) {
  const data = await page.evaluate(([scene, count]) => window.renderScene(scene, count), [name, samples]);
  await writeFile(join(root, `src/assets/3d/${name}.png`), Buffer.from(data.split(",")[1], "base64"));
  console.log(name);
}
await browser.close();
