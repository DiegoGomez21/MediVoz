// Genera public/compartir.jpg (1200 x 630), la imagen que sale al enviar el enlace. Uso: node render/compartir.mjs
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";

const data = async (path, type) => `data:${type};base64,${(await readFile(path)).toString("base64")}`;
const font = await data("node_modules/@fontsource-variable/wix-madefor-display/files/wix-madefor-display-latin-wght-normal.woff2", "font/woff2");
const [phone, pills] = await Promise.all(["hero", "hero-pastillas"].map((name) => data(`src/assets/3d/${name}.png`, "image/png")));
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(`<style>@font-face{font-family:W;src:url(${font});font-weight:400 800}body{margin:0;background:#FFD04F;font-family:W;color:#13204A;overflow:hidden}img{position:absolute;width:800px;right:-60px;top:-90px}h1{position:absolute;left:64px;top:150px;margin:0;width:560px;font-weight:800;font-size:70px;line-height:1;letter-spacing:-.026em}p{position:absolute;left:142px;top:48px;margin:0;font-size:40px;font-weight:800;letter-spacing:-.02em}svg{position:absolute;left:64px;top:46px;width:66px}</style><img src="${phone}"><img src="${pills}"><svg viewBox="10 14 78 72"><path d="M13 48V33a16 16 0 0 1 32 0V48z" fill="#1D4FD7"/><path d="M13 52V67a16 16 0 0 0 32 0V52z" fill="#fff"/><path d="M57 37a20 20 0 0 1 0 26M71 24a37 37 0 0 1 0 52" fill="none" stroke="#13204A" stroke-width="9.5" stroke-linecap="round"/></svg><p>MediVoz</p><h1>La alarma de las medicinas que se contesta hablando</h1>`);
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: "public/compartir.jpg", type: "jpeg", quality: 84 });
await browser.close();
