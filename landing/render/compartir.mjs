// Genera public/compartir.jpg (1200 x 630), la imagen que sale al enviar el enlace. Uso: node render/compartir.mjs
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";

const data = async (path, type) => `data:${type};base64,${(await readFile(path)).toString("base64")}`;
const font = await data("node_modules/@fontsource-variable/wix-madefor-display/files/wix-madefor-display-latin-wght-normal.woff2", "font/woff2");
const [phone, pills] = await Promise.all(["hero", "hero-pastillas"].map((name) => data(`src/assets/3d/${name}.png`, "image/png")));
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(`<style>@font-face{font-family:W;src:url(${font});font-weight:400 800}body{margin:0;background:#FFD04F;font-family:W;color:#13204A;overflow:hidden}img{position:absolute;width:800px;right:-60px;top:-90px}h1{position:absolute;left:64px;top:150px;margin:0;width:560px;font-weight:800;font-size:70px;line-height:1;letter-spacing:-.026em}p{position:absolute;left:142px;top:48px;margin:0;font-size:40px;font-weight:800;letter-spacing:-.02em}svg{position:absolute;left:64px;top:46px;width:66px}</style><img src="${phone}"><img src="${pills}"><svg viewBox="9 23 82 65"><path d="M48.3 25H33a22.5 22.5 0 0 0-10.5 42.4V86L41 70h7.3z" fill="#1D4FD7"/><path d="M51.7 25H67a22.5 22.5 0 0 1 0 45H51.7z" fill="#13204A"/></svg><p>MediVoz</p><h1>La alarma de las medicinas que se contesta hablando</h1>`);
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: "public/compartir.jpg", type: "jpeg", quality: 84 });
await browser.close();
