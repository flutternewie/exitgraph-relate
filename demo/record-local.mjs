// Run with the fixed loopback launcher already listening.
import assert from 'node:assert/strict';
import { access, mkdir, rename, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { launchBrowser } from '../lab/browser.mjs';

if (!process.argv[2]) throw new Error('Pass a new directory for the local recording.');
const dir=resolve(process.argv[2]);await mkdir(dir,{recursive:true});
try {await access(join(dir,'launcher.webm'));throw new Error('Choose an unused directory.');} catch(e){if(e.code!=='ENOENT') throw e;}
const browser=await launchBrowser();
try {
  const viewport={width:1280,height:720};
  const context=await browser.newContext({viewport,recordVideo:{dir,size:viewport}});
  const page=await context.newPage(),video=page.video();
  await page.goto('http://127.0.0.1:4174/',{waitUntil:'networkidle'});
  const launch=page.getByRole('button',{name:'Run isolated test',exact:true});
  await launch.waitFor();
  assert.equal(await page.locator('#source-mode').innerText(),'Recorded demo');
  const initial=await page.locator('footer').innerText();
  await page.evaluate(()=>document.fonts.ready);await page.waitForTimeout(1300);
  const start=performance.now();
  await launch.click();
  await page.getByText('Running fresh sign-ins and protected actions in a disposable local realm…',{exact:true}).waitFor({timeout:22000});
  await page.locator('#source-mode').filter({hasText:'New local run'}).waitFor({timeout:180000});
  const elapsed=(performance.now()-start)/1000;
  const now=await page.locator('footer').innerText();assert.notEqual(now,initial);
  await page.getByRole('button',{name:/Verify after cutover/}).click();
  await page.getByRole('tab',{name:'Access checks',exact:true}).click();
  assert.equal(await page.locator('.access-table .detail-row').count(),4);
  assert.ok((await page.locator('.access-table').innerText()).includes('HTTP 403'));
  const generatedAt=await page.evaluate(async()=>(await (await fetch('/api/lab/report')).json()).generatedAt);
  await page.waitForTimeout(2400);await context.close();
  await rename(await video.path(),join(dir,'launcher.webm'));
  await writeFile(join(dir,'ui-result.json'),JSON.stringify({initial,now,generatedAt,measuredUiSeconds:elapsed},null,2)+'\n');
} finally {await browser.close();}
