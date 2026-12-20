/* Bangladesh tax planning prototype. No tax filing, professional advice or production-grade assessment.
   Monetary arithmetic is in integer poisha; year-specific rules are deliberately separated from the UI. */
const TAX_SOURCE='https://taxeszone9dhaka.gov.bd/uploads/Finance_Act_2026_1786177371_0.pdf#page=142';
const TAX_RULES=Object.freeze({
 '2025':{incomeYear:'2025–2026',assessmentYear:'2026–2027',thresholds:{general:400000,womenSenior:450000,disabilityThirdGender:525000,gazetted:550000},dependentExtra:50000,widths:[300000,400000,500000,2000000,Infinity],rates:[10,15,20,25,30],minimum:5000,newMinimum:1000,source:TAX_SOURCE,version:'Finance Act 2026 · Schedule 2, Part 1, A'},
 '2026':{incomeYear:'2026–2027',assessmentYear:'2027–2028',thresholds:{general:400000,womenSenior:450000,disabilityThirdGender:525000,gazetted:550000},dependentExtra:50000,widths:[300000,400000,500000,2000000,Infinity],rates:[10,15,20,25,30],minimum:5000,newMinimum:1000,source:TAX_SOURCE,version:'Finance Act 2026 · Schedule 2, Part 1, A'}
});
const TAX_CATEGORIES=[['general','General taxpayer'],['womenSenior','Woman / age 65+'],['disabilityThirdGender','Person with disability / third gender'],['gazetted','Eligible gazetted freedom fighter / July warrior']];
const CALC_TABS=[['tools','All calculators'],['tools/tax','Income Tax Calculator'],['tools/savings','Savings Calculator'],['tools/loan','Loan Calculator']];
const currentIncomeYear=String(Number(TODAY.slice(0,4))-(Number(TODAY.slice(5,7))<7?1:0));
const taxRange=y=>({start:y+'-07-01',end:(Number(y)+1)+'-06-30'});
function taxYear(){return TAX_RULES[state.taxYear]?state.taxYear:(TAX_RULES[currentIncomeYear]?currentIncomeYear:'2026')}
function taxRows(y){const {start,end}=taxRange(y);return posted().filter(t=>t.kind==='Income'&&t.date>=start&&t.date<=end&&t.date<=TODAY&&Number.isSafeInteger(t.amount)&&t.amount>0).sort((a,b)=>b.date.localeCompare(a.date))}
function taxKnown(t){return ['salary','freelance'].includes(t.category)}
function taxSum(rows){return rows.reduce((a,t)=>a+t.amount,0)}
function taxDefaults(){return {mode:'auto',view:'estimate',selected:[],manual:'',category:'general',dependents:'0',firstTime:false,additional:'0',exemptions:'0',rebate:'0',paid:'0',surcharge:'0',futureExtra:'0',useRecurring:true}}
function taxScenario(y=taxYear()){state.taxScenarios??={};return state.taxScenarios[y]??=(taxDefaults())}
function taxSelected(y,s){let all=taxRows(y);return s.mode==='auto'?all.filter(taxKnown):s.mode==='selected'?all.filter(t=>s.selected.includes(t.id)):[]}
function taxRead(v){return amount(v===''?'0':v,true)}
function taxForecastRows(y,s){
 const {start,end}=taxRange(y);if(end<=TODAY||s.mode==='manual'||!s.useRecurring)return [];
 let rows=[];
 for(let r of state.recurring.filter(x=>x.active&&x.kind==='Income'&&Number.isSafeInteger(x.amount)&&x.amount>0)){
   if(s.mode==='auto'&&!['salary','freelance'].includes(r.category))continue;
   if(s.mode==='selected'&&!taxSelected(y,s).some(t=>t.category===r.category))continue;
   let date=r.next,count=0,first='',last='',guard=0;
   if(!/^\d{4}-\d{2}-\d{2}$/.test(date))continue;
   while(date<=end&&guard++<600){
     if(date>TODAY&&date>=start&&!posted().some(t=>t.recurringId===r.id&&t.date===date)){count++;first ||=date;last=date}
     let next=advance(date,r.frequency,r.anchor||Number(r.next.slice(8,10)));if(next<=date)break;date=next;
   }
   if(count)rows.push({id:r.id,name:r.name,count,first,last,amount:r.amount*count});
 }
 return rows;
}
function calculateTax(y,s){
 const rule=TAX_RULES[y];if(!rule)throw Error('No verified reference rule set for this income year.');
 let recorded=taxSum(taxRows(y)),selected=s.mode==='manual'?taxRead(s.manual):taxSum(taxSelected(y,s));
 let future= s.view==='forecast'&&taxRange(y).end>TODAY?taxSum(taxForecastRows(y,s))+taxRead(s.futureExtra):0;
 let extra=taxRead(s.additional),gross=selected+extra+future,exempt=taxRead(s.exemptions),rebate=taxRead(s.rebate),paid=taxRead(s.paid),surcharge=taxRead(s.surcharge);
 if(exempt>gross)throw Error('Exemptions and allowable deductions cannot exceed adjusted gross income.');
 let dep=Number(s.dependents);if(!Number.isInteger(dep)||dep<0||dep>20)throw Error('Enter a valid number of eligible dependants (0–20).');
 if(!rule.thresholds[s.category])throw Error('Select a taxpayer category.');
 let taxable=gross-exempt,threshold=(rule.thresholds[s.category]+dep*rule.dependentExtra)*100;
 let remaining=taxable,first=Math.min(remaining,threshold),rows=[{width:threshold,taxed:first,rate:0,tax:0,label:'Tax-free band'}];remaining-=first;
 for(let i=0;i<rule.rates.length;i++){let width=rule.widths[i]*100,part=Math.min(remaining,width);rows.push({width,taxed:part,rate:rule.rates[i],tax:Math.round(part*rule.rates[i]/100),label:i===rule.rates.length-1?'Remaining income':'Next '+money(width)});remaining-=part}
 let slab=rows.reduce((a,r)=>a+r.tax,0);
 if(rebate>slab)throw Error('The tax rebate must not exceed the computed slab tax. Review the verified amount.');
 let minimum=taxable>threshold?(s.firstTime?rule.newMinimum:rule.minimum)*100:0;
 let net=Math.max(minimum,slab-rebate),liability=net+surcharge,balance=Math.max(0,liability-paid),overpaid=Math.max(0,paid-liability);
 return {recorded,selected,future,extra,gross,exempt,taxable,threshold,rows,slab,rebate,minimum,net,surcharge,liability,paid,balance,overpaid};
}
const taxField=(label,key,value,help='')=>'<label class="tax-field">'+esc(label)+'<input data-tax-value="'+key+'" value="'+esc(value)+'" inputmode="decimal" autocomplete="off">'+(help?'<small>'+esc(help)+'</small>':'')+'</label>';
function taxToggle(label,key,checked,desc=''){return '<label class="tax-check-option"><input type="checkbox" data-tax-toggle="'+key+'" '+(checked?'checked':'')+'><span><b>'+esc(label)+'</b>'+(desc?'<small>'+esc(desc)+'</small>':'')+'</span></label>'}
function taxMode(label,desc,value,selected,highlight=false){return '<label class="tax-mode '+(value===selected?'chosen':'')+'"><input type="radio" name="taxMode" value="'+value+'" '+(value===selected?'checked':'')+'><span><b>'+esc(label)+'</b><small>'+esc(desc)+'</small></span>'+(highlight?badge('Default','gray'):'')+'</label>'}
function taxIncomeList(y,s){
 let rows=taxRows(y),selIds=new Set(taxSelected(y,s).map(t=>t.id)),groups={};for(let t of rows)(groups[t.category||'unclassified']??=[]).push(t);
 if(!rows.length)return empty('No recorded income in this income year','wallet')+'<p class="small">Switch to manual income or record a transaction to continue.</p>';
 return '<div class="tax-income-groups">'+Object.entries(groups).map(([id,rs])=>{
  let all=rs.every(t=>selIds.has(t.id)),some=rs.some(t=>selIds.has(t.id)),label=cat(id)?.name||'Unclassified income',known=rs.every(taxKnown);
  return '<details class="tax-income-group" '+(s.mode==='selected'?'open':'')+'><summary><div class="tax-group-title"><span>'+I('chevron')+'</span><div><b>'+esc(label)+'</b><small>'+rs.length+' recorded '+(rs.length===1?'transaction':'transactions')+'</small></div></div><div class="tax-group-total">'+(!known?badge('Review needed','amber'):'')+'<b>'+money(taxSum(rs))+'</b></div></summary>'+(s.mode==='selected'?'<label class="tax-select-all"><input type="checkbox" data-tax-group="'+esc(id)+'" '+(all?'checked':'')+'><span>'+(!all&&some?'Select all (partially selected)':'Select all in category')+'</span></label>':'')+'<div class="tax-income-rows">'+rs.map(t=>'<label class="tax-income-row"><input type="checkbox" data-tax-id="'+esc(t.id)+'" '+(selIds.has(t.id)?'checked':'')+' '+(s.mode==='selected'?'':'disabled')+'><span><b>'+esc(t.description)+'</b><small>'+fmt(t.date)+' · '+esc(acc(t.account)?.name||'Account')+'</small></span><b>'+money(t.amount)+'</b></label>').join('')+'</div></details>';
 }).join('')+'</div>';
}
function taxSummary(y,s){
 try{
   let x=calculateTax(y,s),year=TAX_RULES[y],partial=taxRange(y).end>TODAY&&s.view==='estimate';
   const line=(k,v,cls='')=>'<div class="tax-summary-line '+cls+'"><span>'+esc(k)+'</span><b>'+money(v)+'</b></div>';
   return '<div class="tax-result-hero"><div class="row-split"><span class="tax-result-label">'+(partial?'Provisional year-to-date estimate':s.view==='forecast'?'Projected remaining tax':'Estimated remaining tax')+'</span>'+badge('Estimate','gray')+'</div><strong>'+money(x.balance)+'</strong><p>'+(partial?'Not a full-year figure. Switch to Year-end Forecast to include expected future income.':'Based on the reviewed inputs and selected reference rules.')+'</p></div><div class="tax-summary-body">'+line('Recorded workspace income',x.recorded)+line('Selected / manual income',x.selected)+(s.view==='forecast'?line('Expected future income',x.future):'')+line('Additional income / gross-up',x.extra)+line('Adjusted gross income',x.gross,'strong')+line('Exemptions / deductions',x.exempt)+line('Taxable income',x.taxable,'strong')+line('Tax-free threshold',x.threshold)+line('Progressive slab tax',x.slab)+line('Declared tax rebate',x.rebate)+line('Applicable general minimum',x.minimum)+line('Tax after rebate / minimum',x.net)+line('Declared surcharge / other tax',x.surcharge)+line('Estimated tax liability',x.liability,'strong')+line('Tax already paid',x.paid)+(x.overpaid?line('Excess paid (not a refund determination)',x.overpaid):'')+line('Estimated remaining tax',x.balance,'total')+'</div><div class="tax-result-actions">'+btn('Print / Save PDF','taxPrint','primary','download')+btn('Create tax savings goal','taxGoal','','target')+'</div><p class="small tax-result-foot">Only the general progressive slab and minimum-tax model is automated. Independently verify special rates, exemptions, rebate eligibility, additional minimum taxes, surcharge and credits. Not a tax return.</p>';
 }catch(e){return '<div class="tax-result-hero"><span class="tax-result-label">Review your inputs</span><strong>—</strong><p>'+esc(e.message)+'</p></div>'}
}
function taxSlabs(y,s){try{let x=calculateTax(y,s);return table(['Tax band','Rate','Income in band','Estimated tax'],x.rows.map(r=>[esc(r.label),r.rate+'%',money(r.taxed),money(r.tax)]))}catch(e){return '<p class="small">Correct the inputs to view the slab breakdown.</p>'}}
function taxForecastSection(y,s){
 if(s.view!=='forecast')return '';
 if(taxRange(y).end<=TODAY)return note('This income year has ended. No future income is projected.');
 const rows=taxForecastRows(y,s);
 return '<section class="card panel tax-section"><div class="panel-head"><div><h2>Expected income until 30 June '+(Number(y)+1)+'</h2><p>Only future occurrences after '+fmt(TODAY)+' are projected. No new transactions are created.</p></div>'+chip('calendar')+'</div>'+ (s.mode==='manual'?note('Manual mode does not read recurring templates. Enter the expected remaining income below.'):taxToggle('Include active recurring income','useRecurring',s.useRecurring,'Projected using matching income categories; review before relying on the forecast.'))+ (rows.length?table(['Income template','Future occurrences','Expected amount'],rows.map(r=>[esc(r.name)+'<br><small>'+fmt(r.first)+' – '+fmt(r.last)+'</small>',String(r.count),money(r.amount)])):'<p class="small">No matching future recurring income included.</p>')+taxField('Other expected future income (BDT)','futureExtra',s.futureExtra,'Add expected bonuses or income not in recurring templates.')+'</section>';
}
function taxPage(){
 let y=taxYear(),s=taxScenario(y),r=TAX_RULES[y],rows=taxRows(y),recorded=taxSum(rows),selected=taxSum(taxSelected(y,s)),range=taxRange(y),unreviewed=rows.filter(t=>!taxKnown(t)).length;
 if(range.end<=TODAY&&s.view==='forecast')s.view='estimate';
 return header('Income Tax Calculator','Estimate Bangladesh individual income tax using your recorded finances or your own figures.',link('All calculators','tools','','calculator'))+tabs(CALC_TABS,route)+
 '<div class="tax-top"><section class="card tax-year-card"><div class="row-split"><div><small>Income year · আয়বর্ষ</small><h2>'+esc(r.incomeYear)+'</h2></div>'+badge('Bangladesh','gray')+'</div><label class="tax-year-label">Select income year<select id="taxYear">'+options(Object.entries(TAX_RULES).map(([k,v])=>[k,v.incomeYear]),y)+'</select></label><div class="tax-year-pair"><div><small>Income period</small><b>'+fmt(range.start)+' – '+fmt(range.end)+'</b></div><div><small>Assessment year · করবর্ষ</small><b>'+esc(r.assessmentYear)+'</b></div></div></section><section class="card tax-ledger-card"><div class="row-split"><small>Recorded income</small>'+chip('wallet')+'</div><strong>'+money(recorded)+'</strong><p>'+rows.length+' posted income records · '+(range.end>TODAY?'Year to date through '+fmt(TODAY):'Completed income year')+'</p><small>Transfers, loans, opening balances, reversed entries and drafts are excluded.</small></section></div>'+
 '<div class="tax-viewbar"><div class="tabs"><button type="button" data-action="taxView:estimate" class="'+(s.view==='estimate'?'active':'')+'">Tax Estimate</button><button type="button" data-action="taxView:forecast" '+(range.end<=TODAY?'disabled':'')+' class="'+(s.view==='forecast'?'active':'')+'">Year-end Forecast</button></div><small>'+esc(r.version)+'</small></div>'+
 (range.end>TODAY&&s.view==='estimate'?note('The income year is still in progress. This estimate uses recorded income through '+fmt(TODAY)+', not a full year of earnings.'): '')+
 '<div class="tax-workspace"><div class="tax-main">'+
 '<section class="card panel tax-section"><div class="panel-head"><div><h2>Income source</h2><p>Choose what to include without changing your ledger.</p></div>'+chip('wallet')+'</div><div class="tax-mode-list">'+taxMode('Use workspace income','Automatically include recognized salary and freelance records.','auto',s.mode,true)+taxMode('Select income transactions','Choose individual income records or whole categories.','selected',s.mode)+taxMode('Enter income manually','Provide your own total, without using the ledger.','manual',s.mode)+'</div>'+
 (s.mode==='manual'?taxField('Total manual income (BDT)','manual',s.manual,range.end>TODAY?'Enter recorded or received income through today; add future income in Forecast.':'Enter gross income for the complete income year.'):(unreviewed?note(unreviewed+' income records need review. Automatic mode excludes unclassified/other income; use Select income transactions to include them if appropriate.'):'')+
 '<div class="tax-selected"><div><small>Selected workspace income</small><strong>'+money(selected)+'</strong></div>'+(s.mode==='auto'?btn('Adjust selection','taxSelect','','edit'):btn('Select all','taxSelectAll','small'))+'</div>'+taxIncomeList(y,s))+'</section>'+
 taxForecastSection(y,s)+
 '<section class="card panel tax-section"><div class="panel-head"><div><h2>Taxpayer information</h2><p>Choose the conditions applicable to this individual taxpayer.</p></div>'+chip('user')+'</div><div class="form-grid tax-form"><label>Taxpayer category<select data-tax-select="category">'+options(TAX_CATEGORIES,s.category)+'</select></label><label>Eligible dependants with disabilities<input type="number" min="0" max="20" step="1" data-tax-value="dependents" value="'+esc(s.dependents)+'"><small>Claim only where legally eligible.</small></label></div>'+taxToggle('First-time taxpayer','firstTime',s.firstTime,'Uses the new-taxpayer minimum when taxable income exceeds the threshold.')+'</section>'+
 '<section class="card panel tax-section"><div class="panel-head"><div><h2>Income adjustments & tax already paid</h2><p>Use supported, independently verified amounts. Recorded salary may be take-home pay rather than gross employment income.</p></div>'+chip('file')+'</div><div class="form-grid tax-form">'+taxField('Missing income / gross-up (BDT)','additional',s.additional,'Include unrecorded income and gross-pay corrections.')+taxField('Eligible exemptions / deductions (BDT)','exemptions',s.exemptions,'Enter verified allowable amounts; no automatic salary exemption.')+taxField('Verified tax rebate (BDT)','rebate',s.rebate,'Enter the allowable rebate, not the amount invested.')+taxField('TDS & advance tax paid (BDT)','paid',s.paid,'Enter independently verified credits, without double counting.')+taxField('Additional tax / surcharge (BDT)','surcharge',s.surcharge,'Manually add independently verified special taxes or surcharge.')+'</div><div class="row-split tax-adjust-footer"><small>No transaction or ledger balance will be changed.</small>'+btn('Reset calculator','taxReset','small')+'</div></section>'+
 '<section class="card panel tax-section" id="taxBreakdown"><div class="panel-head"><div><h2>Progressive tax breakdown</h2><p>Tax bands applied to the adjusted taxable income.</p></div></div><div id="taxSlabs">'+taxSlabs(y,s)+'</div></section>'+
 '<section class="card panel tax-section tax-reference"><div class="panel-head"><div><h2>Reference rules</h2><p>'+esc(r.version)+' · Published 30 June 2026</p></div>'+chip('file')+'</div><p>This prototype supports ordinary individual progressive slab estimates for income years 2025–26 and 2026–27. Other years, special income regimes, full statutory eligibility, and complex tax determinations are not modeled.</p><a class="button small" href="'+esc(r.source)+'" target="_blank" rel="noopener noreferrer">View official Finance Act 2026 '+I('arrowRight')+'</a></section></div>'+
 '<aside class="card tax-summary" id="taxResult" aria-live="polite">'+taxSummary(y,s)+'</aside></div>';
}
const oldToolsPage=toolsPage;
function loanCalculator(){
 return header('Loan Calculator','Estimate fixed-rate monthly repayments. No loan offer or approval is involved.')+tabs(CALC_TABS,route)+panel('Loan details','Fixed annual interest and equal monthly payments; excludes fees and insurance.','<div class="form-grid"><label>Principal (BDT)<input data-loan-input id="loanPrincipal" value="500000" inputmode="decimal"></label><label>Annual interest (%)<input data-loan-input id="loanRate" value="10" inputmode="decimal"></label><label>Months<input data-loan-input id="loanMonths" value="36" type="number" min="1" max="360"></label></div><div class="tax-loan-result" id="loanResult">'+loanResult(50000000,10,36)+'</div>')+note('This is an arithmetic illustration, not a lender quote.');
}
function loanResult(principal,rate,months){if(!Number.isSafeInteger(principal)||principal<=0||!Number.isFinite(rate)||rate<0||rate>100||!Number.isInteger(months)||months<1||months>360)return '<p class="small">Enter valid loan details.</p>';let r=rate/1200,payment=r?Math.round(principal*r/(1-Math.pow(1+r,-months))):Math.round(principal/months);let total=payment*months;return '<div class="detail-pairs"><div><small>Estimated monthly repayment</small><b>'+money(payment)+'</b></div><div><small>Estimated total interest</small><b>'+money(Math.max(0,total-principal))+'</b></div><div><small>Estimated total repaid</small><b>'+money(total)+'</b></div></div>'}
function calculatorPage(){
 if(sub==='tax')return taxPage();
 if(sub==='savings')return oldToolsPage().replace('Simple estimates without using your private records.','Estimate monthly savings toward a target.').replace('<section class="card panel">',tabs(CALC_TABS,route)+'<section class="card panel">');
 if(sub==='loan')return loanCalculator();
 return header('Calculators','Plan with useful financial estimates, from your workspace or your own numbers.')+'<div class="calc-cards">'+[['tax','Income Tax Calculator','Estimate Bangladesh income tax from your financial-year records, adjust income and forecast the year end.','calculator','Workspace connected'],['savings','Savings Calculator','Calculate a monthly savings target.','target','Manual'],['loan','Loan Calculator','Estimate fixed-rate monthly repayments.','bank','Manual']].map(([id,n,d,icon,label])=>'<section class="card calc-card"><div class="row-split">'+chip(icon)+badge(label,id==='tax'?'':'gray')+'</div><h2>'+esc(n)+'</h2><p>'+esc(d)+'</p>'+link('Open calculator','tools/'+id,id==='tax'?'primary':'','arrowRight')+'</section>').join('')+'</div>';
}
screens.tools=calculatorPage;
Object.assign(BN,{'Dashboard':'ড্যাশবোর্ড','MAIN MENU':'প্রধান মেনু','FINANCIAL PLANNING':'আর্থিক পরিকল্পনা','INSIGHTS & TOOLS':'বিশ্লেষণ ও টুলস','Organization':'হিসাব সাজান','Explore Features':'আরও সুবিধা','All features':'সব সুবিধা','All calculators':'সব ক্যালকুলেটর','Income Tax Calculator':'আয়কর ক্যালকুলেটর','Savings Calculator':'সঞ্চয় ক্যালকুলেটর','Loan Calculator':'ঋণ ক্যালকুলেটর','Tax Estimate':'কর অনুমান','Year-end Forecast':'বছরশেষের পূর্বাভাস','Income source':'আয়ের উৎস','Use workspace income':'ওয়ার্কস্পেসের আয় ব্যবহার করুন','Select income transactions':'আয়ের লেনদেন নির্বাচন করুন','Enter income manually':'নিজে আয় লিখুন','Recorded income':'রেকর্ড করা আয়','Selected workspace income':'নির্বাচিত আয়','Taxpayer information':'করদাতার তথ্য','Income adjustments & tax already paid':'আয়ের সমন্বয় ও পরিশোধিত কর','Progressive tax breakdown':'করধাপের হিসাব','Estimated remaining tax':'আনুমানিক বাকি কর','Print / Save PDF':'প্রিন্ট / PDF সংরক্ষণ','Create tax savings goal':'কর সঞ্চয়ের লক্ষ্য তৈরি করুন','Adjust selection':'নির্বাচন পরিবর্তন','Select all':'সব নির্বাচন','Reset calculator':'ক্যালকুলেটর রিসেট','Get Started':'শুরু করুন','Taxable income':'করযোগ্য আয়','Open calculator':'ক্যালকুলেটর খুলুন'});
function refreshTaxResult(){if(page!=='tools'||sub!=='tax')return;let y=taxYear(),s=taxScenario(y);let a=$('#taxResult'),b=$('#taxSlabs');if(a){a.innerHTML=taxSummary(y,s);translateUI(a)}if(b){b.innerHTML=taxSlabs(y,s);translateUI(b)}}
function setTaxMode(mode){let y=taxYear(),s=taxScenario(y);if(!['auto','selected','manual'].includes(mode))return;if(mode==='selected'&&s.mode==='auto')s.selected=taxRows(y).filter(taxKnown).map(t=>t.id);if(mode==='manual'&&!s.manual)s.manual=val(taxSum(taxSelected(y,s)));s.mode=mode;save();render()}
function selectTaxIncome(id,checked){let y=taxYear(),s=taxScenario(y);if(s.mode!=='selected'||!taxRows(y).some(t=>t.id===id))return;s.selected=[...new Set(checked?[...s.selected,id]:s.selected.filter(x=>x!==id))];save()}
function taxGoal(){let y=taxYear(),s=taxScenario(y);let x;try{x=calculateTax(y,s)}catch(e){notify(e.message);return}if(x.balance<=0){notify('No positive estimated remaining tax to save for.');return}modal('Create tax savings goal','Optional planning goal only. This does not pay or file any tax.',form(field('Goal name','name','Income tax · '+TAX_RULES[y].incomeYear,'text','required')+field('Target amount (BDT)','target',val(x.balance),'text','required inputmode="decimal"')+field('Target date','due',taxRange(y).end>TODAY?taxRange(y).end:'','date')),'Create goal',v=>{let target=amount(v.target);if(v.due)validDate(v.due,true);state.goals.push({id:uid(),name:requireText(v.name,'Goal name'),target,saved:0,due:v.due,history:[]});log('Tax savings goal created from estimate');done('Savings goal created');go('goals')})}
const beforeTaxHandle=handle;handle=function(action){let [a,id]=action.split(':');let y=taxYear(),s;
 switch(a){
  case 'taxView':s=taxScenario(y);if(id==='estimate'||(id==='forecast'&&taxRange(y).end>TODAY))s.view=id;save();render();break;
  case 'taxSelect':setTaxMode('selected');break;
  case 'taxSelectAll':s=taxScenario(y);s.mode='selected';s.selected=taxRows(y).map(t=>t.id);save();render();break;
  case 'taxReset':state.taxScenarios??={};state.taxScenarios[y]=taxDefaults();save();render();break;
  case 'taxPrint':try{calculateTax(y,taxScenario(y));if(typeof window.print==='function')window.print();else notify('Print is unavailable in this browser.')}catch(e){notify(e.message)}break;
  case 'taxGoal':taxGoal();break;
  default:beforeTaxHandle(action);
 }
};
document.addEventListener('change',e=>{
 let t=e.target,d=t.dataset||{};if(page!=='tools'||sub!=='tax')return;
 let y=taxYear(),s=taxScenario(y);
 if(t.id==='taxYear'&&TAX_RULES[t.value]){state.taxYear=t.value;save();render();return}
 if(t.name==='taxMode'){setTaxMode(t.value);return}
 if(d.taxId!==undefined){selectTaxIncome(d.taxId,t.checked);render();return}
 if(d.taxGroup!==undefined){for(let row of taxRows(y).filter(r=>(r.category||'unclassified')===d.taxGroup))selectTaxIncome(row.id,t.checked);render();return}
 if(d.taxToggle!==undefined){s[d.taxToggle]=t.checked;save();render();return}
 if(d.taxSelect!==undefined){s[d.taxSelect]=t.value;save();refreshTaxResult();return}
});
document.addEventListener('input',e=>{
 let t=e.target,d=t.dataset||{};
 if(page==='tools'&&sub==='tax'&&d.taxValue!==undefined){taxScenario()[d.taxValue]=t.value;save();refreshTaxResult()}
 if(page==='tools'&&sub==='loan'&&t.hasAttribute?.('data-loan-input')){
  try{$('#loanResult').innerHTML=loanResult(amount($('#loanPrincipal').value),Number(normalizeAmount($('#loanRate').value)),Number($('#loanMonths').value))}catch{$('#loanResult').innerHTML='<p>Enter valid loan details.</p>'}
 }
});
const searchBeforeTax=searchModal;
searchModal=function(){searchBeforeTax();let input=$('#pageSearch'),matches=$('#pageMatches');if(!input||!matches||typeof input.addEventListener!=='function')return;const appendCalculatorMatches=()=>{let q=String(input.value||'').toLowerCase();let rows=CALC_TABS.slice(1).filter(([p,n])=>n.toLowerCase().includes(q)||String(BN[n]||'').includes(q));if(typeof matches.insertAdjacentHTML==='function')matches.insertAdjacentHTML('beforeend',rows.map(([p,n])=>'<a class="list-item" href="#'+p+'">'+I('arrowRight')+' '+esc(tr(n))+'</a>').join(''))};input.addEventListener('input',appendCalculatorMatches);appendCalculatorMatches()};
// New nested sections default open when first entered, without forcing them open after manual collapse.
const beforeTaxRender=render;render=function(){state.nav??={};let p=(location.hash||'#dashboard').slice(1).split('/')[0];if(p==='tools'&&state.nav.calculators===undefined)state.nav.calculators=true;if(['categories','payees','tags','groups'].includes(p)&&state.nav.organization===undefined)state.nav.organization=true;beforeTaxRender()};
render();
