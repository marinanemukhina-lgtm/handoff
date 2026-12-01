import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';

import {fileURLToPath} from 'node:url';
const root = fileURLToPath(new URL('../docs/fashion-store-demo/', import.meta.url));
const keys = ['miette.bag', 'miette.saved', 'miette.recent', 'miette.demo.orders', 'miette.demo.inquiries'];
const untouched = ['handoff.audit', 'unrelated.preferences', 'miette.demo.catalog', 'miette.demo.action', 'miette.unknown'];

function boot({confirm = true, blocked} = {}) {
  const seed = {'miette.bag':'{"minuit.S":2}', 'miette.saved':'["minuit"]', 'miette.recent':'["minuit"]'};
  const store = new Map([...keys, ...untouched].map(key => [key, seed[key] || '[]']));
  const elements = new Map();
  const events = {};
  const confirmations = [];
  const element = id => {
    if (!elements.has(id)) elements.set(id, {});
    return elements.get(id);
  };
  const main = element('main');
  main.addEventListener = (name, fn) => { events[name] = fn; };
  main.querySelector = () => null;
  const context = vm.createContext({
    document: {querySelector: element, body:{dataset:{}}}, location:{hash:'#/support'},
    window:{confirm:message=>{ confirmations.push(message); return confirm; }},
    localStorage: {
      getItem:key=>store.get(key) ?? null, setItem:(key,v)=>store.set(key,v),
      removeItem:key=>{ if (blocked===key) throw new Error('Storage unavailable'); store.delete(key); },
      clear:()=>assert.fail('Never clear shared browser storage')
    },
    clearTimeout(){}, addEventListener(){}, looks:[{id:'minuit',name:'Minuit',size:'S',price:200}]
  });
  vm.runInContext(fs.readFileSync(path.join(root,'shop.js'),'utf8'),context);
  vm.runInContext('route(true)',context);
  return {
    store, confirmations, main, element,
    click:()=>events.click({target:{closest:s=>s==='button'?{dataset:{clearDemoData:''}}:null}}),
    refresh:hash=>{context.location.hash=hash;vm.runInContext('route(true)',context);}
  };
}

test('footer points to the disclosure panel and the support route explains local scope', () => {
  const html = fs.readFileSync(path.join(root,'index.html'),'utf8');
  const {main} = boot();
  assert.match(html, /href="#\/support"[^>]*>Данные демо<\/a>/);
  assert.match(main.innerHTML, /Корзина, избранное, просмотренные образы, тестовые заказы и запросы/);
  assert.match(main.innerHTML, /data-clear-demo-data/);
  assert.match(main.innerHTML, /деньги не списываются/i);
});

test('Cancel does not delete a single demo record', () => {
  const site = boot({confirm:false});
  const before = [...site.store];
  site.click();
  assert.equal(site.confirmations.length, 1);
  assert.match(site.confirmations[0], /тестовые заказы и запросы/i);
  assert.deepEqual([...site.store], before);
  assert.equal(site.element('#count').textContent, 2);
});

test('confirmed reset clears only the visitor allowlist, including the in-memory cart', () => {
  const site = boot();
  site.click();
  assert.equal(site.confirmations.length, 1);
  for (const key of keys) assert.equal(site.store.has(key),false,key);
  for (const key of untouched) assert.equal(site.store.get(key),'[]',key);
  assert.equal(site.element('#count').textContent,0);
  assert.match(site.element('#demo-data-result').textContent, /удалены/i);
  site.refresh('#/bag');
  assert.match(site.main.innerHTML, /Корзина пока пуста/);
});

test('unavailable storage is not reported as fully cleared', () => {
  const site = boot({blocked:'miette.demo.orders'});
  site.click();
  assert.equal(site.store.has('miette.demo.orders'),true);
  for(const key of untouched) assert.equal(site.store.has(key),true);
  assert.match(site.element('#demo-data-result').textContent, /не удалось удалить все/i);
});
