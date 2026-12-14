// Run against the actual production bundle. No third-party requests, even for OCR.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { preview } from "vite";

const output = "_review_screenshots";
await mkdir(output, {recursive:true});
const browser = await chromium.launch({headless:true, executablePath:process.env.CHROMIUM_PATH});
const server = await preview({preview:{host:"127.0.0.1", port:0, strictPort:false}});
const base = server.resolvedUrls.local[0];

async function visit(width, height) {
  const page = await browser.newPage({viewport:{width,height}});
  page.setDefaultTimeout(9000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => { if (message.type() === "error") errors.push(message.text()); });
  page.on("request", r => {
    if (r.method() !== "GET" || !(r.url().startsWith(base) || /^(blob|data):/.test(r.url()))) errors.push(r.method()+" "+r.url().slice(0,80));
  });
  const shot = name => page.screenshot({path:`${output}/${width}-${name}.png`});
  const fits = async () => {
    const overflow = await page.evaluate(() => [...document.querySelectorAll("html,dialog[open],.tablewrap,.tabs,.candidates")]
      .filter(el => el.scrollWidth > el.clientWidth+1).map(el => [el.className,el.scrollWidth,el.clientWidth]));
    assert.deepEqual(overflow,[],page.url()+" horizontal overflow: "+JSON.stringify(overflow));
  };
  const byText = name => page.getByText(name,{exact:true});
  const button = name => page.getByRole("button", {name, exact:true});
  await page.goto(base);
  await page.waitForTimeout(5000);
  await fits();
  await shot("landing");
  const decision = await page.locator(".answer-list").boundingBox();
  assert.ok(decision.y+decision.height <= height, "First interview answers must fit");
  assert.match(await page.locator("h1").innerText(), /\$1,342/);
  assert.ok((await page.locator("h1").innerText()).trim().split(/\s+/).length < 12);
  const words = await page.evaluate(() => {
    const tree = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node, count=0;
    while ((node=tree.nextNode())) {
      const range = document.createRange();
      range.selectNodeContents(node);
      const box = range.getBoundingClientRect();
      if (box.height && box.top<innerHeight && node.textContent.trim()) count+=node.textContent.trim().split(/\s+/).filter(t=>/[A-Za-z0-9]/.test(t)).length;
    }
    return count;
  });
  console.log(width, words,"words above fold");
  assert.ok(words<=60, String(words));
  await page.locator("main button").first().click();
  await byText("$561").waitFor();
  await byText("Was Danielle’s ticket for speeding?").waitFor();
  await fits();
  await page.waitForTimeout(1100);
  await shot("speeding");
  for (const [name,delta] of [["Major conviction","$2,174"],["Impaired driving","$4,954"],["First at-fault accident","$1,342"]]) {
    await button(name).click();
    await byText(delta).waitFor();
    await fits();
  }

  await button("Marcus").click();
  await button("Yes").click();
  await byText("Open notes").click();
  await page.locator(".notes").waitFor();
  assert.match(await page.locator(".notes").innerText(), /Marcus.*Yes/);
  await fits();
  await byText("Return to the interview").click();
  await button("Reset").click();
  await page.locator(".extract").click();
  await page.locator(".pv-sheet .hl").waitFor();
  assert.match(await page.locator(".pv-sheet img").getAttribute("src"), /C02-p2/);
  await fits();
  await page.locator(".identity").click();
  await button("Run 2").click();
  assert.match(await page.locator(".audit [role=status]").innerText(), /\$130,000.*Confirm/);
  await byText("Inspect the decision").click();
  await page.locator(".frow.is-on").getByText("Could not verify.").waitFor();
  await fits();
  await page.locator(".identity").click();

  await button("Check file").click();
  await page.locator("#test-vin").fill("1M8GDM9AXKP042788");
  await byText("VIN check digit matches.").waitFor();
  await page.locator("#test-vin").fill("1M8GDM9A0KP042788");
  await page.locator(".issue").waitFor();
  await page.locator("input[type=file]").setInputFiles("public/certs/C04.pdf");
  await page.locator("#corrected").waitFor();
  assert.equal(await page.locator("#corrected").inputValue(),"1FTFW1E55MFA32816");
  await page.locator(".issue").waitFor();
  await fits();
  await shot("pdf");
  await page.locator("#corrected").fill("1M8GDM9AXKP042788");
  await byText("VIN check digit matches.").waitFor();
  await button("Undo change").click();
  await button("Full page").click();
  await fits();
  await button("Clear file").click();

  // Create a new photo in memory. The browser must read its actual pixels.
  const photo = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width=900; c.height=210;
    const ctx=c.getContext("2d");
    ctx.fillStyle="white"; ctx.fillRect(0,0,c.width,c.height);
    ctx.fillStyle="black"; ctx.font="50px sans-serif";
    ctx.fillText("Sample policy premium",55,75);
    ctx.fillText("$7,654",55,160);
    return c.toDataURL("image/jpeg",.96).split(",")[1];
  });
  await page.keyboard.press("Escape");
  await page.locator(".file-zone").evaluate((target, bytes) => {
    const files = new DataTransfer();
    const image = Uint8Array.from(atob(bytes), c => c.charCodeAt(0));
    files.items.add(new File([image], "new.jpg", {type:"image/jpeg"}));
    target.dispatchEvent(new DragEvent("drop",{dataTransfer:files,bubbles:true,cancelable:true}));
  }, photo);
  await page.locator("#corrected").waitFor({timeout:45000});
  assert.equal(await page.locator("#corrected").inputValue(),"$7,654");
  await page.locator("#corrected").fill("$102.05");
  await page.locator(".issue").waitFor();
  await shot("photo");
  await fits();
  await page.keyboard.press("Escape");
  for (const route of ["results","how","C03/spec","C04","C06/log/run2"]) {
    await page.goto(base+"#/"+route);
    await page.locator(route==="results" || route==="how" ? ".doc h1" : ".panel").waitFor();
    await page.waitForTimeout(200);
    await fits();
  }
  assert.deepEqual(errors,[]);
  await page.close();
  console.log(width, "passed");
}

try {
  for (const [width,height] of [[1440,900],[390,844]]) await visit(width,height);
} finally {
  await browser.close();
  await server.close();
}
