/** Native keyboard oracle and real project admission for the DOM-backed textbox. */
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {chromium} from 'playwright';
import {JSDOM} from 'jsdom';

const editor=new URL('../../ui/index.html',import.meta.url).href;
const ready=page=>page.waitForFunction(()=>window._npcProject?.project()&&!window._npcProject.hasUnsavedWork()&&!window._npcPreview.status().pending);

/** The same fixture runs in real DOMs in both realms; no assertion is excluded. */
function prepareNativeOracle({source,offset}) {
  const target=globalThis.document,input=target.getElementById('projectJson');input.closest('details').open=true;input.value=source;
  const original=target.getElementById('native-json-oracle');if(original)original.remove();
  const native=target.createElement('textarea');native.id='native-json-oracle';native.value=source;input.parentNode.append(native);native.setSelectionRange(offset,offset);
  input.focus();input.setSelectionRange(offset,offset);
}

/** Exercise actual full-document selection, not an automation-only viewport DOM range. */
async function replaceCurrentDocument(page, id, text) {
  await page.locator('#'+id).focus();
  const length=await page.evaluate('document.activeElement.value.length');
  await page.keyboard.press('Control+a');
  assert.deepEqual(await page.evaluate('({start:document.activeElement.selectionStart,end:document.activeElement.selectionEnd})'),{start:0,end:length});
  await page.keyboard.insertText(text);
  assert.equal(await page.evaluate('document.activeElement.value'),text);
}

test('complete plaintext JSON widget matches native typing, paste-like insertion, boundaries and replacement', {timeout:60000}, async()=>{
  const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  try{
    const page=await browser.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.goto(editor);await ready(page);
    await page.context().grantPermissions(['clipboard-read','clipboard-write']);
    const source=Array.from({length:1030},(_,index)=>'line '+index+' é😀').join('\n');
    const boundary=source.indexOf('\nline 256');
    const fixture=new JSDOM('<details><textarea id="projectJson"></textarea></details>');
    assert.equal(Object.hasOwn(globalThis,'document'),false);globalThis.document=fixture.window.document;
    try{
      for(const offset of [0,4,boundary,boundary+1,source.length]){
        prepareNativeOracle({source,offset});
        const input=fixture.window.document.getElementById('projectJson'),native=fixture.window.document.getElementById('native-json-oracle');
        assert.equal(input.value,source);assert.equal(native.value,source);assert.equal(input.selectionStart,offset);assert.equal(native.selectionStart,offset);assert.equal(input.closest('details').open,true);
      }
    }finally{Reflect.deleteProperty(globalThis,'document');fixture.window.close();}
    for(const offset of [0,4,boundary,boundary+1,source.length])for(const operation of ['keys','replace','insert','paste','undo']){
      await page.evaluate(prepareNativeOracle,{source,offset});
      for(const id of ['projectJson','native-json-oracle']){
        await page.locator('#'+id).focus();
        if(operation==='keys'){await page.keyboard.type(' ');await page.keyboard.press('Enter');await page.keyboard.press('Enter');await page.keyboard.press('Backspace');}
        else if(operation==='replace')await replaceCurrentDocument(page,id,'replacement\n\nline é😀\n');
        else if(operation==='insert')await page.keyboard.insertText('paste-like\n\ninsert é😀\n');
        else if(operation==='paste'){await page.evaluate(()=>navigator.clipboard.writeText('real clipboard\n\ninsert é😀\n'));await page.keyboard.press('Control+v');}
        else{await page.keyboard.type('x');await page.keyboard.press('Control+z');await page.keyboard.press('Control+Shift+z');}
      }
      const result=await page.evaluate(()=>({actual:document.getElementById('projectJson').value,expected:document.getElementById('native-json-oracle').value}));
      assert.equal(result.actual,result.expected,'native literal parity at '+offset+' / '+operation);
    }
    assert.deepEqual(errors,[]);
  }finally{await browser.close();}
});

test('project JSON widget preserves focus, complete drafts, BFCache and explicit apply; unsupported browsers keep native input', {timeout:60000}, async()=>{
  const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
  try{
    for(const fallback of [false,true]){
      const context=await browser.newContext({offline:true});
      if(fallback)await context.addInitScript(()=>Reflect.deleteProperty(window,'ResizeObserver'));
      const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));page.on('dialog',dialog=>dialog.accept());
      try{
        await page.goto(editor);await ready(page);
        const initial=await page.evaluate(()=>({raw:window._npcProject.export(),tag:document.getElementById('projectJson').tagName}));
        assert.equal(initial.tag,fallback?'TEXTAREA':'DIV');
        await page.evaluate(()=>{document.getElementById('projectJson').closest('details').open=true;window.__jsonIdentity=document.getElementById('projectJson');});
        await page.locator('#projectJsonLabel').click();assert.equal(await page.locator('#projectJson').evaluate(input=>input===document.activeElement),true);
        const colors=await page.locator('#projectJson').evaluate(input=>({caret:getComputedStyle(input).caretColor,text:getComputedStyle(input).color}));assert.equal(colors.caret,colors.text);
        await replaceCurrentDocument(page,'projectJson','{ malformed complete draft\n é😀');
        await page.evaluate(()=>window._npcPreview.capture());
        assert.equal(await page.locator('#projectJson').evaluate(input=>input.value),'{ malformed complete draft\n é😀');
        assert.equal(await page.evaluate(()=>window._npcProject.export()),initial.raw);
        await page.evaluate(()=>{window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true}));window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true}));});
        assert.equal(await page.locator('#projectJson').evaluate(input=>input===window.__jsonIdentity),true);
        await replaceCurrentDocument(page,'projectJson',initial.raw);
        await page.locator('#projectJsonApply').click();await ready(page);
        assert.equal(await page.evaluate(()=>window._npcProject.export()),initial.raw);
        await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:false})));
        assert.equal(await page.evaluate(()=>Object.hasOwn(window.__jsonIdentity,'value')),false);
        assert.deepEqual(errors,[]);
      }finally{await context.close();}
    }
  }finally{await browser.close();}
});

test('large programmatic replacements retain the complete editable text across change boundaries', { timeout: 60000 }, async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox'] });
  try {
    const context = await browser.newContext({ offline: true });
    const page = await context.newPage(), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(editor); await ready(page);
    const original = await page.evaluate('window._npcProject.export()');
    const base = '0123456789abcde\n'.repeat(2047) + ' '.repeat(15) + '😀\n' + 'JSON preview row\n'.repeat(65000);
    const changed = base.slice(0, 32767) + '🪐\n' + base.slice(32770).replace('JSON preview row', 'Changed preview!');
    assert.equal(base.length, changed.length);
    await page.evaluate(`(() => {
      const input = document.getElementById('projectJson');
      input.closest('details').open = true;
      input.value = ${JSON.stringify(base)};
      input.setSelectionRange(32766, 32770);
      input.value = ${JSON.stringify(changed)};
    })()`);
    const input = page.locator('#projectJson');
    assert.ok(await page.evaluate(`document.getElementById('projectJson').value === ${JSON.stringify(changed)}`));
    assert.equal(await page.evaluate("document.getElementById('projectJson').selectionStart"), 0);
    await input.focus();
    await page.evaluate("document.getElementById('projectJson').setSelectionRange(32767, 32769)");
    await page.keyboard.insertText('é');
    const edited = changed.slice(0, 32767) + 'é' + changed.slice(32769);
    assert.ok(await page.evaluate(`document.getElementById('projectJson').value === ${JSON.stringify(edited)}`));
    await page.keyboard.press('Control+z');
    assert.ok(await page.evaluate(`document.getElementById('projectJson').value === ${JSON.stringify(changed)}`));
    assert.equal(await page.evaluate('window._npcProject.export()'), original);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
