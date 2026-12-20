const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const nodes=new Map();
function node(id){if(!nodes.has(id))nodes.set(id,{innerHTML:'',textContent:'',dataset:{},hidden:true,classList:{add(){},remove(){},toggle(){},contains(){return false}},setAttribute(){},focus(){}});return nodes.get(id)}
const events={};
const context=vm.createContext({console,Intl,Math,Date,Set,URL,Blob,Uint8Array,atob,clearTimeout(){},setTimeout(){},localStorage:{getItem(){return null},setItem(){}},document:{documentElement:{dataset:{}},querySelector:id=>id==="#app-payload"?null:node(id),querySelectorAll(){return[]},addEventListener(k,f){events[k]=f}}});
for(const f of ['icons.js','landing.js'])vm.runInContext(fs.readFileSync(path.join(root,'assets',f),'utf8'),context,{filename:f});
const run=s=>vm.runInContext(s,context);
assert(node('#demo-dynamic').innerHTML.includes('Income &amp; expenses'));
assert(node('#ai-conversation').innerHTML.includes('get_financial_summary'));
assert(node('#calculator-panel').innerHTML.includes('Income Tax Calculator'));
assert(node('#calc-result').innerHTML.includes('30,000'));
assert.equal(run("parseAmount('৭,০০,০০০.৫০')"),70000050);
assert.throws(()=>run("parseAmount('-100')"));
assert.throws(()=>run("parseAmount('12.345')"));
assert.equal(run("taxEstimate({year:'2026',income:70000000,category:'general'}).balance"),3000000);
assert.equal(run("taxEstimate({year:'2025',income:40000000,category:'general'}).balance"),0);
assert.equal(run("taxEstimate({year:'2026',income:40000100,category:'general'}).balance"),500000);
assert.equal(run("taxEstimate({year:'2026',income:40000100,category:'general',firstTime:true}).balance"),100000);
assert.equal(run("taxEstimate({year:'2026',income:40000100,category:'womenSenior'}).balance"),0);
assert.equal(run("taxEstimate({year:'2026',income:45000000,category:'general',dependents:1}).balance"),0);
assert.equal(run("taxEstimate({year:'2026',income:70000000,category:'general',paid:2000000}).balance"),1000000);
assert.equal(run("taxEstimate({year:'2026',income:70000000,category:'general',paid:4000000}).excess"),1000000);
assert.equal(run('savingsEstimate(10000000,2500000,12).monthly'),625000);
assert.equal(run('savingsEstimate(10000000,12000000,12).monthly'),0);
assert.equal(run('loanEstimate(50000000,0,10).payment'),5000000);
assert.equal(run('loanEstimate(50000000,9.5,36).payment'),1601647);
assert.throws(()=>run('loanEstimate(0,9.5,36)'));
for(let k of ['overview','spending','planning']){run('demoView='+JSON.stringify(k)+';renderDemo()');assert(node('#demo-dynamic').innerHTML.length>1000);assert(!node('#demo-dynamic').innerHTML.includes('NaN'))}
run("prompt='draft';renderAI()");assert(node('#ai-conversation').innerHTML.includes('Awaiting approval'));
run("draftState='approved';renderAI()");assert(node('#ai-conversation').innerHTML.includes('Approved in demo'));assert(node('#ai-conversation').innerHTML.includes('No financial transaction was created'));
run("prompt='budget';renderAI()");assert(node('#ai-conversation').innerHTML.includes('get_budget_status'));
for(let k of ['tax','savings','loan']){run('calcView='+JSON.stringify(k)+';calcPanel()');assert(node('#calc-result').innerHTML.length>200);assert(!node('#calc-result').innerHTML.includes('NaN'))}
run("calcView='loan';calcValues.loan.principal='abc';renderCalcResult()");assert(node('#calc-result').innerHTML.includes('Enter a valid amount'));
run("calcView='tax';lang='bn';renderAll()");assert(node('#calculator-panel').innerHTML.includes('আয়কর ক্যালকুলেটর'));assert(node('#calc-result').innerHTML.includes('৩০,০০০'));
run("theme='dark';applyTheme()");assert.equal(context.document.documentElement.dataset.theme,'dark');
run("interest.add('family');renderUpcoming()");assert(node('#upcoming-grid').innerHTML.includes('আগ্রহ সংরক্ষিত'));
assert.equal(run("appHref('dashboard')"),'app-preview.html#dashboard');
console.log('Passed dashboard views, tax reference boundaries, Bengali amount input, savings and EMI, AI example and demo approvals, calculator invalid states, localization, theme, future feature interest and app route checks.');
