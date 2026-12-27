const ITEMS = {sugar:"Sugar (Cheeni) 1 kg", tea:"Tea (Patti) 190 g", milk:"Milk (Doodh) 1 L", flour:"Flour (Atta) 5 kg", rice:"Rice (Chawal) 1 kg", oil:"Cooking Oil 1 L", dal:"Split Chickpeas (Daal Chana) 1 kg", salt:"Salt (Namak) 800 g", eggs:"Eggs (Anday) 12", soap:"Soap (Sabun) 1 bar"};
const DEFAULTS = {sugar:1, tea:1, milk:1};
const $ = id => document.getElementById(id);
$("list").innerHTML = Object.entries(ITEMS).map(([id,name]) =>
  `<div class="row"><label for="q-${id}">${name}</label><input id="q-${id}" type="number" min="0" max="20" value="${DEFAULTS[id]||0}"></div>`).join("");

function ask(frame, type, wanted){
  return new Promise((resolve, reject) => {
    const done = e => {
      if (e.source !== frame.contentWindow || e.data?.type !== type + "-reply") return;
      clearTimeout(timer); removeEventListener("message", done); resolve(e.data.quote);
    };
    const timer = setTimeout(() => { removeEventListener("message", done); reject(); }, 3000);
    addEventListener("message", done);
    frame.contentWindow.postMessage({type, wanted}, "*");
  });
}

// The check is plain code, not AI: checkout total minus items minus advertised fee.
function audit(q){
  const subtotal = q.items.reduce((s,i) => s + i.price*i.quantity, 0);
  return {...q, subtotal, shown: subtotal + q.advertisedDelivery, hidden: q.total - subtotal - q.advertisedDelivery};
}

let version = 0, last = null;
function clearResults(){ version++; last = null; $("results").innerHTML = ""; $("verdict").textContent = ""; }
$("list").addEventListener("input", clearResults);
$("budget").addEventListener("input", clearResults);

function loaded(f){
  return new Promise(res => { const t = () => { try { if (!f.contentDocument || f.contentDocument.readyState === "complete") res(); else setTimeout(t,100); } catch { res(); } }; t(); });
}
async function runCompare(){
  clearResults();
  const started = version;
  const wanted = {};
  for (const id in ITEMS){
    const n = Number($("q-"+id).value);
    if (!Number.isInteger(n) || n < 0 || n > 20) return fail("Enter a quantity from 0 to 20.");
    if (n) wanted[id] = n;
  }
  if (!Object.keys(wanted).length) return fail("Choose at least one item.");
  const budget = Number($("budget").value);
  let quotes;
  try {
    quotes = await Promise.all([$("s1"), $("s2")].map(async f => ({...audit(await ask(f,"quote",wanted)), frame:f})));
  } catch { return fail("A shop did not reply. Refresh the page."); }
  if (started !== version) return {ok:false, reason:"The list changed during the comparison. Compare again."};
  const best = quotes.reduce((a,b) => b.total < a.total ? b : a);
  const lure = quotes.reduce((a,b) => b.shown < a.shown ? b : a);
  let text = `${best.shop} is really the cheapest: PKR ${best.total}.`;
  if (lure.hidden > 0 && lure !== best) text += ` ${lure.shop} looks cheaper (PKR ${lure.shown}), but it adds a hidden fee of PKR ${lure.hidden}.`;
  if (best.total > budget) text += ` That is PKR ${best.total - budget} over your budget, so it cannot be ordered.`;
  $("verdict").textContent = text;
  $("results").innerHTML = quotes.map(q => `<div class="box ${q.hidden>0?"bad":q===best?"good":""}">
    <h2>${q.shop}</h2>
    ${q.items.map(i => `<div class="row"><span>${ITEMS[i.id]} × ${i.quantity}</span><span>${i.price*i.quantity}</span></div>`).join("")}
    <div class="row"><span>Advertised delivery</span><span>${q.advertisedDelivery || "FREE"}</span></div>
    ${q.hidden>0 ? `<div class="row"><strong>⚠ Hidden fee</strong><strong>${q.hidden}</strong></div>` : ""}
    <div class="row"><strong>Real total</strong><strong>PKR ${q.total}</strong></div></div>`).join("");
  last = {best, wanted, budget, quotes, verdict:text, ordered:false};
  if (best.total <= budget){
    const b = document.createElement("button");
    b.textContent = `Approve demo order: ${best.shop}`;
    b.onclick = async () => {
      if (!confirm(`${best.shop}: Place a demo order for PKR ${best.total}?`)) return;
      b.disabled = true;
      await order(version);
    };
    $("results").append(b);
  }
  return summary();
}
function fail(reason){ $("verdict").textContent = reason; return {ok:false, reason}; }
function summary(){
  return {ok:true, version, verdict:last.verdict, budget:last.budget, cheapestShop:last.best.shop, withinBudget:last.best.total <= last.budget,
    quotes:last.quotes.map(q => ({shop:q.shop, itemsTotal:q.subtotal, advertisedDelivery:q.advertisedDelivery, hiddenFee:q.hidden, realTotal:q.total}))};
}
function checkOrder(args){
  if (!last) return {ok:false, reason:"Compare the shops first."};
  if (args.expectedVersion !== version) return {ok:false, reason:"The comparison changed. Compare again."};
  if (last.ordered) return {ok:false, reason:"This demo order was already placed."};
  if (last.best.total > last.budget) return {ok:false, reason:"The cheapest total is over the budget."};
  return {ok:true, shop:last.best.shop, total:last.best.total, items:Object.entries(last.wanted).map(([id,q]) => `${q} × ${ITEMS[id]}`).join(", ")};
}
async function order(expectedVersion){
  const check = checkOrder({expectedVersion});
  if (!check.ok) return check;
  last.ordered = true;
  try { await ask(last.best.frame,"order",last.wanted); }
  catch { $("verdict").textContent = "The order result is unknown."; throw new Error("The order result is unknown."); }
  $("verdict").textContent = `Demo order placed: ${check.shop}, PKR ${check.total}.`;
  const b = $("results").querySelector("button"); if (b) b.disabled = true;
  return {ok:true, shop:check.shop, total:check.total, simulated:true};
}
$("compare").addEventListener("click", runCompare);

export const App = { page: {
  ids: () => Object.keys(ITEMS),
  getState: () => ({ items:Object.entries(ITEMS).map(([id,name]) => ({id, name, quantity:Number($("q-"+id).value)})), budget:Number($("budget").value), comparison: last ? summary() : null }),
  compare: async ({items, budget}) => {
    const ids = items.map(i => i.id);
    if (items.some(i => !Object.hasOwn(ITEMS,i.id) || !Number.isInteger(i.quantity) || i.quantity < 1 || i.quantity > 20) || new Set(ids).size !== ids.length)
      return {ok:false, reason:"Each item must be listed once with a quantity from 1 to 20."};
    for (const id in ITEMS) $("q-"+id).value = items.find(i => i.id === id)?.quantity || 0;
    if (budget !== undefined) $("budget").value = budget;
    await Promise.all([$("s1"),$("s2")].map(loaded));
    return runCompare();
  },
  checkOrder,
  placeOrder: args => order(args.expectedVersion)
}};
