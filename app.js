// Simple frontend using fetch to communicate with backend
const API = '';

async function api(path, opts){
  const res = await fetch('/api' + path, opts);
  if(!res.ok){
    const txt = await res.text();
    throw new Error(txt || res.statusText);
  }
  return res.json();
}

async function refreshPeople(){
  const people = await api('/people');
  const list = document.getElementById('peopleList');
  const payer = document.getElementById('payerSelect');
  list.innerHTML=''; payer.innerHTML='';
  people.forEach(p => {
    const li = document.createElement('li');
    li.textContent = p.name;
    list.appendChild(li);
    const opt = document.createElement('option');
    opt.value = p.id; opt.textContent = p.name;
    payer.appendChild(opt);
  });

  // build shares inputs
  const sharesArea = document.getElementById('sharesArea');
  sharesArea.innerHTML = '';
  people.forEach(p => {
    const wrapper = document.createElement('div');
    wrapper.innerHTML = `<label>${p.name} share: <input type="number" min="0" step="0.01" data-person="${p.id}" value="0" /></label>`;
    sharesArea.appendChild(wrapper);
  });
}

document.getElementById('addPersonBtn').addEventListener('click', async ()=>{
  const name = document.getElementById('personName').value.trim();
  if(!name) return alert('enter name');
  await api('/people', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({name})});
  document.getElementById('personName').value='';
  await refreshPeople();
  await refreshExpenses();
  await refreshSummary();
});

document.getElementById('expenseForm').addEventListener('submit', async (e)=>{
  e.preventDefault();
  const payer_id = parseInt(document.getElementById('payerSelect').value);
  const amount = parseFloat(document.getElementById('amount').value);
  const description = document.getElementById('desc').value;
  const date = document.getElementById('expDate').value || new Date().toISOString().slice(0,10);
  const inputs = Array.from(document.querySelectorAll('#sharesArea input'));
  const shares = inputs.map(inp => ({person_id: parseInt(inp.dataset.person), share: parseFloat(inp.value)||0}));
  await api('/expenses', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({payer_id, amount, description, date, shares})});
  document.getElementById('expenseForm').reset();
  await refreshExpenses();
  await refreshSummary();
});

async function refreshExpenses(){
  const exps = await api('/expenses');
  const el = document.getElementById('expensesList');
  el.innerHTML='';
  exps.forEach(e => {
    const li = document.createElement('li');
    li.innerHTML = `<div><strong>${e.payer_name||'Unknown'}</strong> paid ₹${e.amount} • ${e.description}</div><div>${new Date(e.date).toLocaleDateString()}</div>`;
    el.appendChild(li);
  });
}

async function refreshSummary(){
  const s = await api('/summary');
  const area = document.getElementById('summaryArea');
  area.innerHTML = '';
  s.people.forEach(p => {
    const d = document.createElement('div');
    d.textContent = `${p.name}: net ₹${p.net} (paid ₹${p.paid} - owed ₹${p.owed})`;
    area.appendChild(d);
  });
}

// initial load
(async ()=>{
  try{
    await refreshPeople();
    await refreshExpenses();
    await refreshSummary();
  }catch(e){
    console.error(e);
  }
})();
