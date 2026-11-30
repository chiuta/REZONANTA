// REZONANTA: import CSV în planul de comunicare (dus-întors cu exportul, ghilimele, ;, antet în alte limbi, formule, limbi).
import path from "node:path"; import {fileURLToPath} from "node:url"; import {createRequire} from "node:module"; import fs from "node:fs"; import os from "node:os";
const require = createRequire(process.env.PW_ROOT || import.meta.url);
const {chromium} = require("playwright");
const FILE = "file://" + path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "index.html");
let ok = 0, bad = 0; const check = (n, c, x) => { if (c) { ok++; console.log("  ok   " + n); } else { bad++; console.log("  FAIL " + n + (x !== undefined ? " -> " + JSON.stringify(x) : "")); } };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "rzcsv-"));
const b = await chromium.launch({executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--no-sandbox"]});
const ctx = await b.newContext({acceptDownloads: true, serviceWorkers: "block"}); const net = [], errs = [];
await ctx.route(/^https?:/, (r) => { net.push(r.request().url()); r.abort(); });
const p = await ctx.newPage(); p.on("pageerror", (e) => errs.push(e.message)); p.on("dialog", (d) => d.dismiss());
await p.goto(FILE); await p.waitForTimeout(900);
const lang = async (l) => { await p.evaluate((l) => { const s = document.querySelector("#lang,#langsel") || [...document.querySelectorAll("select")].find((x) => [...x.options].some((o) => o.value === "fr")); s.value = l; s.dispatchEvent(new Event("change", {bubbles: true})); }, l); await p.waitForTimeout(200); };
async function imp(name, content) { const f = path.join(tmp, name); fs.writeFileSync(f, content); const [fc] = await Promise.all([p.waitForEvent("filechooser"), p.click("#planImp")]); await fc.setFiles(f); await p.waitForTimeout(300); }
const rows = () => p.evaluate(() => [...document.querySelectorAll("#planT tbody tr")].map((tr) => [...tr.querySelectorAll("textarea")].map((t) => t.value)));
await p.evaluate(() => { document.querySelector("#t-plan").click(); }); await p.waitForTimeout(200);
// 1. antet ro + ghilimele cu virgulă și linie nouă + formulă protejată
await imp("a.csv", '﻿"Public","Mesaj","Canal","Frecvență","Indicator","Cine"\r\n"Tineri","Salut, lume\nal doilea rând","Video","2 / săpt.","vizualizări","Ana"\r\n"X","\'=SUM(A1)","","","",""\r\n');
let r = await rows();
check("antet ro sărit, 2 rânduri importate", r.length === 2, r);
check("virgulă și linie nouă în ghilimele păstrate", r[0][1] === "Salut, lume\nal doilea rând" && r[0][5] === "Ana", r[0]);
check("apostrof de protecție a formulei scos la import", r[1][1] === "=SUM(A1)", r[1]);
// 2. separator ; și antet în franceză, fără antet
await lang("fr");
await imp("b.csv", "Public;Message;Canal;Fréquence;Indicateur;Qui\nPresse;Preuve;Communiqué;1 / mois;parutions;Dan\nFără antet;m;c;f;k;r");
r = await rows();
check("`;` și antet francez: +2 rânduri (total 4)", r.length === 4 && r[2][0] === "Presse" && r[3][0] === "Fără antet", r);
// 3. fișier gol → nimic adăugat
await imp("c.csv", "\n\n");
check("CSV gol: nu schimbă planul", (await rows()).length === 4);
check("CSV gol: mesaj în toast", /CSV/.test(await p.textContent("#toast")), await p.textContent("#toast"));
// 4. limita de 200 de rânduri
await imp("d.csv", Array.from({length: 250}, (_, i) => "p" + i + ",m,c,f,k,r").join("\n"));
check("limita de 200 de rânduri respectată", (await rows()).length === 200);
// 5. persistă după reîncărcare
await p.reload(); await p.waitForTimeout(700); await p.evaluate(() => document.querySelector("#t-plan").click());
check("rândurile importate se păstrează după reîncărcare", (await rows()).length === 200);
// 6. buton tradus în 8 limbi
const labs = new Set();
for (const l of ["ro", "en", "fr", "de", "es", "it", "hu", "pt"]) { await lang(l); labs.add(await p.textContent("#planImp")); }
check("eticheta butonului în limbi: cel puțin 6 variante distincte", labs.size >= 6, [...labs]);
check("fără cereri de rețea", net.length === 0, net.slice(0, 3));
check("fără erori JS", errs.length === 0, errs);
await b.close(); console.log(ok + " ok, " + bad + " FAIL"); process.exit(bad ? 1 : 0);
