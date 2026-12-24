const $ = (s, root=document) => root.querySelector(s);
const $$ = (s, root=document) => [...root.querySelectorAll(s)];

const state = {
  current: 'onboarding',
  stack: ['onboarding'],
  language: localStorage.getItem('chiya-language') || 'English',
  theme: localStorage.getItem('chiya-theme') || 'light',
  cart: Number(localStorage.getItem('chiya-cart') || 0),
  farms: JSON.parse(localStorage.getItem('chiya-farms') || 'null') || [
    {id:1,name:'Sunsari Tea Farm',location:'Dharan, Sunsari',area:'12.5 ha',health:'86%',image:'assets/farm.svg'},
    {id:2,name:'Panchthar Garden',location:'Phidim, Panchthar',area:'8.3 ha',health:'91%',image:'assets/tea-hero.svg'},
    {id:3,name:'Ilam Organic Farm',location:'Ilam',area:'15.0 ha',health:'79%',image:'assets/farm.svg'}
  ],
  tasks: JSON.parse(localStorage.getItem('chiya-tasks') || 'null') || [
    {id:1,title:'Inspect Plot B leaves',meta:'Sunsari Farm · 8:00 AM',done:false,priority:'High'},
    {id:2,title:'Clear drainage channel',meta:'Sunsari Farm · Before rain',done:false,priority:'Medium'},
    {id:3,title:'Record sensor readings',meta:'Panchthar Garden · 4:00 PM',done:true,priority:'Normal'}
  ],
  history: JSON.parse(localStorage.getItem('chiya-history') || 'null') || [
    {id:1,name:'Brown Blight',farm:'Sunsari Farm · Plot B',date:'Today, 10:30 AM',status:'Medium',image:'assets/leaf-disease.svg',type:'disease'},
    {id:2,name:'Healthy Leaf',farm:'Panchthar Garden · Plot A',date:'Yesterday, 8:40 AM',status:'Healthy',image:'assets/leaf-healthy.svg',type:'healthy'},
    {id:3,name:'Red Leaf Spot',farm:'Ilam Organic Farm · Plot C',date:'14 Jun, 9:15 AM',status:'Low',image:'assets/leaf-disease.svg',type:'disease'},
    {id:4,name:'Red Spider Mite',farm:'Sunsari Farm · Plot A',date:'12 Jun, 11:05 AM',status:'High',image:'assets/leaf-disease.svg',type:'pest'}
  ]
};

const diseases = [
  {name:'Brown Blight',nepali:'ब्राउन ब्लाइट',type:'Fungal disease',image:'assets/leaf-disease.svg',symptoms:'Brown circular lesions, dry tissue and spreading spots.'},
  {name:'Gray Blight',nepali:'ग्रे ब्लाइट',type:'Fungal disease',image:'assets/leaf-disease.svg',symptoms:'Gray-centred lesions with darker margins.'},
  {name:'Red Leaf Spot',nepali:'रातो पात दाग',type:'Fungal disease',image:'assets/leaf-disease.svg',symptoms:'Reddish or brown spots across the leaf surface.'},
  {name:'Algal Leaf Spot',nepali:'एल्गल लिफ स्पट',type:'Algal disease',image:'assets/leaf-disease.svg',symptoms:'Orange or rust-like circular patches.'},
  {name:'Red Spider Mite',nepali:'रातो माकुरो',type:'Pest',image:'assets/leaf-disease.svg',symptoms:'Bronzing, tiny specks and reduced leaf quality.'},
  {name:'Healthy Tea Leaf',nepali:'स्वस्थ चिया पात',type:'Healthy',image:'assets/leaf-healthy.svg',symptoms:'Even green colour with no visible lesions.'}
];

const products = [
  {name:'Organic Compost',category:'Organic input',price:'£8.50',icon:'🌿'},
  {name:'Soil pH Test Kit',category:'Farm tool',price:'£12.00',icon:'🧪'},
  {name:'Pruning Shears',category:'Farm tool',price:'£15.99',icon:'✂️'},
  {name:'Soil Testing Service',category:'Service',price:'£25.00',icon:'🔬'},
  {name:'Moisture Sensor',category:'Smart farming',price:'£18.50',icon:'📡'},
  {name:'Protective Gloves',category:'Safety',price:'£6.00',icon:'🧤'}
];

const notifications = [
  {icon:'🌧️',title:'Heavy rain expected',text:'Check drainage in Plot B tomorrow morning.',time:'10 minutes ago',unread:true},
  {icon:'🦠',title:'High fungal disease risk',text:'Humidity may remain above 75% for the next 24 hours.',time:'1 hour ago',unread:true},
  {icon:'💧',title:'Soil moisture is low',text:'Sensor 02 recorded 18% moisture in Plot B.',time:'Yesterday',unread:false},
  {icon:'👩‍🌾',title:'Expert replied',text:'Your disease diagnosis request has a new response.',time:'2 days ago',unread:false}
];

const posts = [
  {author:'Maya Rai',group:'Ilam Organic Farmers',avatar:'👩‍🌾',text:'Has anyone seen these brown spots after continuous rain? I improved drainage and removed infected leaves.',image:'assets/leaf-disease.svg',likes:18},
  {author:'Kiran Limbu',group:'Panchthar Tea Group',avatar:'👨‍🌾',text:'Today we completed compost turning. The pile is heating evenly and has no bad smell.',image:'assets/farm.svg',likes:27}
];

const i18n = {
  English:{namaste:'Namaste',greetingTime:'Good morning'},
  Nepali:{namaste:'नमस्ते',greetingTime:'शुभ प्रभात'}
};

function saveState(){
  localStorage.setItem('chiya-language', state.language);
  localStorage.setItem('chiya-theme', state.theme);
  localStorage.setItem('chiya-cart', state.cart);
  localStorage.setItem('chiya-farms', JSON.stringify(state.farms));
  localStorage.setItem('chiya-tasks', JSON.stringify(state.tasks));
  localStorage.setItem('chiya-history', JSON.stringify(state.history));
}

function showScreen(name, push=true){
  const target = $(`[data-screen="${name}"]`);
  if(!target) return;
  $$('.screen').forEach(s=>s.classList.remove('active'));
  target.classList.add('active');
  if(push && state.current !== name) state.stack.push(name);
  state.current = name;
  const noNav = ['onboarding','auth','scan','ai-assistant'].includes(name);
  $('#bottomNav').classList.toggle('show', !noNav);
  $$('[data-nav]').forEach(b=>b.classList.toggle('active', b.dataset.nav===name));
  const scroll = $('.screen-scroll',target);
  if(scroll) scroll.scrollTop=0;
  closeMore();
  if(name==='analytics') drawAnalyticsChart();
  if(name==='sensors') drawSensorChart();
}
function goBack(){
  if(state.stack.length>1) state.stack.pop();
  showScreen(state.stack[state.stack.length-1] || 'home', false);
}
function toast(message){
  const el=$('#toast');el.textContent=message;el.classList.add('show');
  clearTimeout(toast.t);toast.t=setTimeout(()=>el.classList.remove('show'),2300);
}
function modal(html){
  $('#modalBody').innerHTML=html;$('#modalBackdrop').classList.add('show');
}
function closeModal(){ $('#modalBackdrop').classList.remove('show') }

function openMore(){ $('#moreSheet').classList.add('show');$('#sheetBackdrop').classList.add('show') }
function closeMore(){ $('#moreSheet').classList.remove('show');$('#sheetBackdrop').classList.remove('show') }

function applyTheme(){
  document.body.classList.toggle('dark',state.theme==='dark');
  $('#darkModeToggle').checked=state.theme==='dark';
}
function applyLanguage(){
  $$('[data-i18n]').forEach(el=>{
    const key=el.dataset.i18n;
    if(i18n[state.language]?.[key]) el.textContent=i18n[state.language][key];
  });
  $('#languageValue').textContent=state.language;
}
function chooseLanguage(){
  modal(`<h3>Choose language</h3><p>Select the app interface language.</p>
  <div class="language-grid"><button data-language="English">English</button><button data-language="Nepali">नेपाली</button></div>`);
  $$('[data-language]',$('#modalBody')).forEach(b=>b.addEventListener('click',()=>{
    state.language=b.dataset.language;applyLanguage();saveState();closeModal();
    toast(state.language==='Nepali'?'भाषा नेपालीमा परिवर्तन भयो':'Language changed to English');
  }));
}

function renderFarms(filter=''){
  const list=$('#farmList'); if(!list) return;
  const q=filter.toLowerCase();
  list.innerHTML=state.farms.filter(f=>(f.name+' '+f.location).toLowerCase().includes(q)).map(f=>`
    <article class="farm-card" data-farm-id="${f.id}">
      <img src="${f.image}" alt="${f.name}">
      <div class="farm-card-info"><h3>${f.name}</h3><small>📍 ${f.location} · Health ${f.health}</small><span>${f.area}</span></div>
    </article>`).join('');
  $$('[data-farm-id]',list).forEach(card=>card.addEventListener('click',()=>{
    const farm=state.farms.find(f=>f.id===Number(card.dataset.farmId));
    $('#farmDetailTitle').textContent=farm.name;
    showScreen('farm-detail');
  }));
}
function renderTasks(filter='all'){
  const target=$('#taskList'); if(!target) return;
  let tasks=state.tasks;
  if(filter==='pending') tasks=tasks.filter(t=>!t.done);
  if(filter==='done') tasks=tasks.filter(t=>t.done);
  target.innerHTML=tasks.length?tasks.map(t=>`
    <article class="task-item ${t.done?'done':''}" data-task="${t.id}">
      <button class="task-check">${t.done?'✓':''}</button>
      <div class="task-info"><b>${t.title}</b><small>${t.meta} · ${t.priority}</small></div>
      <button class="task-delete">×</button>
    </article>`).join(''):`<div class="card center"><p class="muted">No tasks in this view.</p></div>`;
  $$('.task-item',target).forEach(item=>{
    $('.task-check',item).addEventListener('click',()=>{
      const t=state.tasks.find(x=>x.id===Number(item.dataset.task));t.done=!t.done;saveState();renderTasks(filter);renderHomeTasks();
    });
    $('.task-delete',item).addEventListener('click',()=>{
      state.tasks=state.tasks.filter(x=>x.id!==Number(item.dataset.task));saveState();renderTasks(filter);renderHomeTasks();toast('Task removed');
    });
  });
}
function renderHomeTasks(){
  const target=$('#homeTaskList');if(!target)return;
  target.innerHTML=state.tasks.filter(t=>!t.done).slice(0,2).map(t=>`<article><input type="checkbox" disabled><div><b>${t.title}</b><small>${t.meta}</small></div></article>`).join('') || '<p class="muted small">All tasks completed.</p>';
}
function renderHistory(filter=''){
  const target=$('#historyList');if(!target)return;
  const q=filter.toLowerCase();
  target.innerHTML=state.history.filter(h=>(h.name+' '+h.farm).toLowerCase().includes(q)).map(h=>`
    <article class="history-list-item" data-history="${h.id}">
      <img src="${h.image}" alt="${h.name}">
      <div class="grow"><b>${h.name}</b><small>${h.farm}</small><small>${h.date}</small></div>
      <span class="status-pill ${h.status==='High'?'danger':h.status==='Healthy'?'healthy':'warning'}">${h.status}</span>
    </article>`).join('');
  $$('[data-history]',target).forEach(x=>x.addEventListener('click',()=>showScreen('result')));
}
function renderDiseases(filter=''){
  const target=$('#diseaseGrid');if(!target)return;
  const q=filter.toLowerCase();
  target.innerHTML=diseases.filter(d=>(d.name+' '+d.nepali+' '+d.symptoms).toLowerCase().includes(q)).map((d,i)=>`
  <button class="disease-card" data-disease="${i}"><img src="${d.image}" alt="${d.name}"><div><b>${d.name}</b><small>${d.nepali}</small><small>${d.type}</small></div></button>`).join('');
  $$('[data-disease]',target).forEach(b=>b.addEventListener('click',()=>{
    const d=diseases[Number(b.dataset.disease)];
    modal(`<h3>${d.name}</h3><p><b>${d.nepali}</b></p><img src="${d.image}" style="width:100%;height:180px;object-fit:cover;border-radius:14px"><p>${d.symptoms}</p><p><b>Advice:</b> Inspect several leaves, record the affected plot and seek expert confirmation for serious cases.</p><div class="modal-actions"><button class="btn primary full" data-modal-go="scan">Scan a Leaf</button><button class="btn soft full" data-modal-go="expert">Ask Expert</button></div>`);
    $$('[data-modal-go]',$('#modalBody')).forEach(x=>x.addEventListener('click',()=>{closeModal();showScreen(x.dataset.modalGo)}));
  }));
}
function renderProducts(filter=''){
  const target=$('#productGrid');if(!target)return;
  const q=filter.toLowerCase();
  target.innerHTML=products.filter(p=>(p.name+' '+p.category).toLowerCase().includes(q)).map((p,i)=>`
  <article class="product-card"><div class="product-image">${p.icon}</div><div><h3>${p.name}</h3><small>${p.category}</small><div class="product-bottom"><b>${p.price}</b><button class="add-cart" data-product="${i}">＋</button></div></div></article>`).join('');
  $$('.add-cart',target).forEach(b=>b.addEventListener('click',()=>{state.cart++;saveState();updateCart();toast('Added to demo cart')}));
}
function renderNotifications(){
  const target=$('#notificationList');if(!target)return;
  target.innerHTML=notifications.map((n,i)=>`<article class="notification-item ${n.unread?'unread':''}" data-notification="${i}"><span>${n.icon}</span><div><b>${n.title}</b><p>${n.text}</p><small>${n.time}</small></div></article>`).join('');
}
function renderCommunity(){
  $('#communityFeed').innerHTML=posts.map((p,i)=>`
  <article class="post-card"><div class="post-head"><span class="post-avatar">${p.avatar}</span><div><b>${p.author}</b><small>${p.group}</small></div></div><p>${p.text}</p><img class="post-image" src="${p.image}" alt="Community post"><div class="post-actions"><button data-like="${i}">♡ ${p.likes}</button><button>💬 Comment</button><button>↗ Share</button></div></article>`).join('');
  $$('[data-like]').forEach(b=>b.addEventListener('click',()=>{const p=posts[Number(b.dataset.like)];p.likes++;b.textContent=`♥ ${p.likes}`}));
}
function updateCounts(){
  $('#cartCount').textContent=state.cart;
  $('#scanCountHome').textContent=state.history.length;
  $('#profileScanCount').textContent=state.history.length;
}
function updateCart(){updateCounts()}

function drawLineChart(canvasId, values, stroke='#238b43', fill='rgba(35,139,67,.12)'){
  const canvas=document.getElementById(canvasId); if(!canvas) return;
  const ctx=canvas.getContext('2d'); const w=canvas.width,h=canvas.height; ctx.clearRect(0,0,w,h);
  const pad=22, max=Math.max(...values)+5,min=Math.min(...values)-5;
  ctx.strokeStyle=getComputedStyle(document.body).getPropertyValue('--line');ctx.lineWidth=1;
  for(let i=1;i<4;i++){const y=pad+(h-pad*2)*i/4;ctx.beginPath();ctx.moveTo(pad,y);ctx.lineTo(w-pad,y);ctx.stroke()}
  const pts=values.map((v,i)=>({x:pad+i*(w-pad*2)/(values.length-1),y:h-pad-(v-min)*(h-pad*2)/(max-min)}));
  ctx.beginPath();ctx.moveTo(pts[0].x,h-pad);pts.forEach(p=>ctx.lineTo(p.x,p.y));ctx.lineTo(pts[pts.length-1].x,h-pad);ctx.closePath();ctx.fillStyle=fill;ctx.fill();
  ctx.beginPath();pts.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.strokeStyle=stroke;ctx.lineWidth=3;ctx.stroke();
  pts.forEach(p=>{ctx.beginPath();ctx.arc(p.x,p.y,4,0,Math.PI*2);ctx.fillStyle=stroke;ctx.fill()})
}
function drawSensorChart(){setTimeout(()=>drawLineChart('sensorChart',[44,41,39,35,34,31,32],'#3a8fcb','rgba(58,143,203,.12)'),30)}
function drawAnalyticsChart(){setTimeout(()=>drawLineChart('analyticsChart',[12,10,9,11,8,7,6],'#238b43','rgba(35,139,67,.12)'),30)}

function addTaskModal(){
  modal(`<h3>Add Farm Task</h3><form id="modalTaskForm" class="form active">
    <label>Task name<input required id="newTaskTitle" placeholder="Example: Inspect Plot B"></label>
    <label>Schedule<input required id="newTaskMeta" placeholder="Tomorrow, 8:00 AM"></label>
    <label>Priority<select id="newTaskPriority"><option>Normal</option><option>Medium</option><option>High</option></select></label>
    <button class="btn primary full" type="submit">Add Task</button></form>`);
  $('#modalTaskForm').addEventListener('submit',e=>{e.preventDefault();state.tasks.unshift({id:Date.now(),title:$('#newTaskTitle').value,meta:$('#newTaskMeta').value,priority:$('#newTaskPriority').value,done:false});saveState();renderTasks();renderHomeTasks();closeModal();toast('Task added')});
}
function addFarmModal(){
  modal(`<h3>Add New Farm</h3><form id="modalFarmForm" class="form active">
    <label>Farm name<input required id="newFarmName" placeholder="My Tea Farm"></label>
    <label>Location<input required id="newFarmLocation" placeholder="District, municipality"></label>
    <label>Farm area<input required id="newFarmArea" placeholder="5.0 ha"></label>
    <button class="btn primary full" type="submit">Save Farm</button></form>`);
  $('#modalFarmForm').addEventListener('submit',e=>{e.preventDefault();state.farms.push({id:Date.now(),name:$('#newFarmName').value,location:$('#newFarmLocation').value,area:$('#newFarmArea').value,health:'Not assessed',image:'assets/farm.svg'});saveState();renderFarms();closeModal();toast('Farm added')});
}

function startScan(){
  const loader=$('#scanLoader'), bar=$('#scanProgress'), text=$('#scanStep'), percent=$('#scanPercent');
  loader.classList.add('show');let p=0;
  const steps=[[18,'Checking image quality...'],[42,'Locating the tea leaf...'],[68,'Comparing disease patterns...'],[88,'Estimating affected area...'],[100,'Preparing recommendations...']];
  const timer=setInterval(()=>{p+=2;bar.style.width=p+'%';percent.textContent=p+'%';for(const [v,t] of steps){if(p>=v)text.textContent=t}if(p>=100){clearInterval(timer);setTimeout(()=>{loader.classList.remove('show');$('#resultImage').src=$('#scanPreviewImage').src;showScreen('result')},450)}},45);
}

function botReply(message){
  const lower=message.toLowerCase();let reply='I can help with tea disease symptoms, soil care, organic manure, farm tasks and scan history.';
  if(lower.includes('yellow')) reply='Yellow leaves may be linked to nutrient deficiency, poor drainage, root stress or disease. Check whether yellowing starts on old or young leaves, inspect the roots and use a soil test before adding fertiliser.';
  if(lower.includes('compost')||lower.includes('manure')) reply='Use well-decomposed cow or buffalo dung mixed with dry plant material. Keep it moist, turn it regularly and avoid applying fresh dung directly around young roots.';
  if(lower.includes('scan')) reply=`Your most recent saved scan is Brown Blight in Sunsari Farm, Plot B, with medium severity.`;
  if(lower.includes('rain')) reply='Heavy rain can increase leaf wetness and fungal risk. Clear drainage, inspect lower leaves and avoid unnecessary irrigation.';
  return reply;
}
function addChatMessage(text,type='user'){
  const area=$('#chatArea');const node=document.createElement('div');node.className=`chat-message ${type}`;
  node.innerHTML=type==='bot'?`<span class="bot-avatar">🌱</span><div><p>${text}</p><small>Now</small></div>`:`<div><p>${text}</p><small>Now</small></div>`;
  area.appendChild(node);area.scrollTop=area.scrollHeight;
}

// navigation
$$('[data-go]').forEach(el=>el.addEventListener('click',()=>showScreen(el.dataset.go)));
$$('[data-nav]').forEach(el=>el.addEventListener('click',()=>showScreen(el.dataset.nav)));
$$('[data-back]').forEach(el=>el.addEventListener('click',goBack));
$('#demoAccess').addEventListener('click',()=>showScreen('home'));
$('#moreButton').addEventListener('click',openMore);
$('#closeMore').addEventListener('click',closeMore);
$('#sheetBackdrop').addEventListener('click',closeMore);
$$('.more-sheet [data-go]').forEach(b=>b.addEventListener('click',()=>{showScreen(b.dataset.go);closeMore()}));

// modal
$('#modalClose').addEventListener('click',closeModal);
$('#modalBackdrop').addEventListener('click',e=>{if(e.target===$('#modalBackdrop'))closeModal()});

// auth
$$('[data-auth-tab]').forEach(b=>b.addEventListener('click',()=>{
  $$('[data-auth-tab]').forEach(x=>x.classList.toggle('active',x===b));
  $$('[data-auth-form]').forEach(f=>f.classList.toggle('active',f.dataset.authForm===b.dataset.authTab));
}));
$$('.password-toggle').forEach(b=>b.addEventListener('click',()=>{const input=b.previousElementSibling;input.type=input.type==='password'?'text':'password'}));
$('#loginForm').addEventListener('submit',e=>{e.preventDefault();showScreen('home');toast('Welcome back')});
$('#registerForm').addEventListener('submit',e=>{e.preventDefault();showScreen('home');toast('Farmer account created')});
$('#forgotPassword').addEventListener('click',()=>modal('<h3>Reset password</h3><p>Enter your phone or email in the full application to receive a verification code.</p><button class="btn primary full" onclick="document.querySelector(`#modalBackdrop`).classList.remove(`show`)">Continue</button>'));
$('#authLanguage').addEventListener('click',chooseLanguage);

// home/tools
$('#customizeTools').addEventListener('click',()=>toast('Quick-tool customisation opened'));
$('#farmSearch').addEventListener('input',e=>renderFarms(e.target.value));
$('#openAddFarm').addEventListener('click',addFarmModal);
$('#addPlot').addEventListener('click',()=>toast('New plot form opened'));
$('#farmMenu').addEventListener('click',()=>toast('Farm options opened'));

// scan
$('#captureButton').addEventListener('click',startScan);
$('#leafUpload').addEventListener('change',e=>{const file=e.target.files[0];if(!file)return;const url=URL.createObjectURL(file);$('#scanPreviewImage').src=url;toast('Image loaded. Tap scan button.')});
$('#flashToggle').addEventListener('click',e=>{e.currentTarget.classList.toggle('active');toast(e.currentTarget.classList.contains('active')?'Flash on':'Flash off')});
$('#scanTips').addEventListener('click',()=>modal('<h3>Better scan tips</h3><ul><li>Use natural daylight.</li><li>Place one tea leaf on a simple background.</li><li>Keep the full leaf visible.</li><li>Avoid shadows, blur and water drops.</li><li>Scan both sides when symptoms are unclear.</li></ul>'));

// result
$('#shareResult').addEventListener('click',()=>toast('Result share link copied'));
$('#zoomResult').addEventListener('click',()=>modal(`<img src="${$('#resultImage').src}" style="width:100%;border-radius:15px"><p>Zoomed diagnosis image</p>`));
$('#showHeatmap').addEventListener('click',()=>toast('Affected regions highlighted in preview'));
$('#saveDiagnosis').addEventListener('click',()=>{state.history.unshift({id:Date.now(),name:'Brown Blight',farm:'Sunsari Farm · Plot B',date:'Just now',status:'Medium',image:$('#resultImage').src,type:'disease'});saveState();renderHistory();updateCounts();toast('Diagnosis saved to history')});
$('#scheduleFollowup').addEventListener('click',()=>{state.tasks.unshift({id:Date.now(),title:'Follow-up scan for Brown Blight',meta:'Sunsari Farm · In 7 days',done:false,priority:'High'});saveState();renderTasks();renderHomeTasks();toast('Follow-up task created')});

// treatment
$$('#treatmentTabs [data-tab]').forEach(b=>b.addEventListener('click',()=>{$$('#treatmentTabs [data-tab]').forEach(x=>x.classList.toggle('active',x===b));$$('[data-panel]').forEach(p=>p.classList.toggle('active',p.dataset.panel===b.dataset.tab))}));
$('#addTreatmentTasks').addEventListener('click',()=>{['Remove infected leaves','Improve airflow in Plot B','Inspect Plot B after 7 days'].forEach((title,i)=>state.tasks.unshift({id:Date.now()+i,title,meta:'Sunsari Farm · Treatment plan',done:false,priority:i===2?'High':'Medium'}));saveState();renderTasks();renderHomeTasks();toast('Treatment tasks added')});
$('#bookmarkTreatment').addEventListener('click',e=>{e.currentTarget.textContent=e.currentTarget.textContent==='☆'?'★':'☆';toast('Treatment plan updated')});

// sensors/weather
$('#refreshSensors').addEventListener('click',()=>{drawSensorChart();toast('Sensor readings refreshed')});
$('#pairSensor').addEventListener('click',()=>modal('<h3>Pair new sensor</h3><p>Turn on the ESP32 sensor device and enter its pairing code.</p><div class="form active"><label>Pairing code<input placeholder="Example: TEA-2048"></label><button class="btn primary full" onclick="document.querySelector(`#modalBackdrop`).classList.remove(`show`)">Connect Device</button></div>'));
$('#sensorRange').addEventListener('change',drawSensorChart);
$('#weatherLocation').addEventListener('click',()=>toast('Using saved farm location'));
$('#weatherDetails').addEventListener('click',()=>toast('Hourly forecast opened'));

// tasks
$('#openAddTask').addEventListener('click',addTaskModal);
$$('[data-task-filter]').forEach(b=>b.addEventListener('click',()=>{$$('[data-task-filter]').forEach(x=>x.classList.toggle('active',x===b));renderTasks(b.dataset.taskFilter)}));
$$('#dateStrip button').forEach(b=>b.addEventListener('click',()=>{$$('#dateStrip button').forEach(x=>x.classList.toggle('active',x===b));toast(`Tasks for ${$('b',b).textContent} June`)}));

// history/library
$('#historySearch').addEventListener('input',e=>renderHistory(e.target.value));
$('#historyFilter').addEventListener('click',()=>toast('History filter opened'));
$('#diseaseSearch').addEventListener('input',e=>renderDiseases(e.target.value));
$('#libraryFilter').addEventListener('click',()=>toast('Library filters opened'));

// calculators
$('#soilForm').addEventListener('submit',e=>{e.preventDefault();const ph=Number($('#soilPh').value),organic=Number($('#soilOrganic').value),drainage=$('#soilDrainage').value;let score=80,notes=[];if(ph<4.5){score-=12;notes.push('Soil is strongly acidic. Seek local advice before applying lime.')}else if(ph>5.5){score-=10;notes.push('pH is above the common tea preference range.')}else notes.push('pH is within a commonly suitable acidic range for tea.');if(organic<3){score-=8;notes.push('Organic matter appears low; consider a soil-test-based compost plan.')}if(drainage==='Poor'){score-=18;notes.push('Poor drainage can increase root and fungal problems.')}$('#soilResult').innerHTML=`<article class="analysis-result"><h3>Estimated soil health: ${Math.max(score,30)}%</h3>${notes.map(n=>`<p>• ${n}</p>`).join('')}<button class="btn soft full" id="soilTaskButton">Create improvement tasks</button></article>`;$('#soilTaskButton').addEventListener('click',()=>{state.tasks.unshift({id:Date.now(),title:'Review soil improvement plan',meta:'Sunsari Farm · This week',done:false,priority:'Medium'});saveState();renderTasks();renderHomeTasks();toast('Soil task added')})});
$('#soilHelp').addEventListener('click',()=>modal('<h3>Understanding the soil form</h3><p>Enter values from a real soil laboratory or field test. The app should not guess fertiliser quantities without verified measurements.</p>'));
$('#manureForm').addEventListener('submit',e=>{e.preventDefault();const area=Number($('#manureArea').value),age=$('#plantAge').value,level=$('#organicLevel').value;let base=age==='young'?2.0:3.5;if(level==='low')base*=1.25;if(level==='high')base*=0.75;const estimate=(base*area).toFixed(1);$('#manureResult').innerHTML=`<article class="analysis-result"><h3>Educational planning range</h3><p>For ${area} hectare(s), the prototype estimates approximately <b>${estimate} tonnes</b> of fully decomposed material as a planning placeholder.</p><p>Confirm the actual quantity through soil testing and local agricultural guidance.</p><button class="btn soft full" id="manureTaskButton">Add application reminder</button></article>`;$('#manureTaskButton').addEventListener('click',()=>{state.tasks.unshift({id:Date.now(),title:'Review organic manure application',meta:'Farm plan · Confirm with soil test',done:false,priority:'Normal'});saveState();renderTasks();renderHomeTasks();toast('Reminder added')})});
$('#saveManureGuide').addEventListener('click',e=>{e.currentTarget.textContent=e.currentTarget.textContent==='☆'?'★':'☆';toast('Guide saved offline')});

// AI chat
$('#chatForm').addEventListener('submit',e=>{e.preventDefault();const input=$('#chatText'),msg=input.value.trim();if(!msg)return;addChatMessage(msg,'user');input.value='';setTimeout(()=>addChatMessage(botReply(msg),'bot'),450)});
$$('#chatSuggestions button').forEach(b=>b.addEventListener('click',()=>{const msg=b.textContent;addChatMessage(msg,'user');setTimeout(()=>addChatMessage(botReply(msg),'bot'),350)}));
$('#clearChat').addEventListener('click',()=>{$('#chatArea').innerHTML='<div class="chat-message bot"><span class="bot-avatar">🌱</span><div><p>Chat cleared. What would you like help with?</p><small>Now</small></div></div>'});
$('#voiceInput').addEventListener('click',()=>toast('Voice input activated in preview mode'));

// expert/community
$('#expertForm').addEventListener('submit',e=>{e.preventDefault();toast('Expert request submitted');$('#expertText').value=''});
$('#expertFile').addEventListener('change',()=>toast('Photo attached'));
$('#bookCall').addEventListener('click',()=>modal('<h3>Book an expert call</h3><div class="form active"><label>Preferred date<input type="date"></label><label>Preferred time<input type="time"></label><button class="btn primary full" onclick="document.querySelector(`#modalBackdrop`).classList.remove(`show`)">Request Call</button></div>'));
$('#expertHistory').addEventListener('click',()=>toast('Consultation history opened'));
$('#openNewPost').addEventListener('click',()=>modal('<h3>Create Community Post</h3><form id="newPostForm" class="form active"><label>Your message<textarea id="newPostText" required placeholder="Share a tea farming question or useful experience..."></textarea></label><button class="btn primary full" type="submit">Publish Post</button></form>'));
document.addEventListener('submit',e=>{if(e.target.id==='newPostForm'){e.preventDefault();posts.unshift({author:'Darsan Khanal',group:'My Farm',avatar:'👨‍🌾',text:$('#newPostText').value,image:'assets/leaf-healthy.svg',likes:0});renderCommunity();closeModal();toast('Post published')}});

// marketplace
$('#productSearch').addEventListener('input',e=>renderProducts(e.target.value));
$('#openCart').addEventListener('click',()=>modal(`<h3>Demo Cart</h3><p>You have <b>${state.cart}</b> item(s) in the prototype cart.</p><p>Payments are not included in this frontend demo.</p><button class="btn primary full" onclick="document.querySelector('#modalBackdrop').classList.remove('show')">Continue Browsing</button>`));

// learning/analytics
$$('[data-lesson]').forEach(b=>b.addEventListener('click',()=>modal(`<h3>${b.dataset.lesson}</h3><p>This lesson contains short reading material, Nepali audio, images, a practical checklist and a five-question quiz.</p><div class="modal-actions"><button class="btn primary full" id="startLesson">Start lesson</button><button class="btn soft full">Download for offline use</button></div>`)));
$('#learningDownloads').addEventListener('click',()=>toast('Offline lessons opened'));
$('#exportAnalytics').addEventListener('click',()=>toast('Analytics report prepared for export'));

// notifications/profile/settings
$('#markAllRead').addEventListener('click',()=>{notifications.forEach(n=>n.unread=false);renderNotifications();toast('All notifications marked as read')});
$('#editProfile').addEventListener('click',()=>modal('<h3>Edit Profile</h3><div class="form active"><label>Name<input value="Darsan Khanal"></label><label>Role<input value="Tea Farm Manager"></label><button class="btn primary full" onclick="document.querySelector(`#modalBackdrop`).classList.remove(`show`)">Save Changes</button></div>'));
$('#emergencyHelp').addEventListener('click',()=>modal('<h3>Emergency Farm Report</h3><p>Select the urgent problem. The full application can send the report to a cooperative or local agriculture office.</p><div class="language-grid"><button>🐛 Pest outbreak</button><button>🌧️ Flood or landslide</button><button>🔥 Fire or heat damage</button><button>☣️ Chemical contamination</button></div>'));
$('#logoutBtn').addEventListener('click',()=>{state.stack=['auth'];showScreen('auth',false);toast('Logged out of demo')});
$('#languageSetting').addEventListener('click',chooseLanguage);
$('#darkModeToggle').addEventListener('change',e=>{state.theme=e.target.checked?'dark':'light';applyTheme();saveState();if(state.current==='analytics')drawAnalyticsChart();if(state.current==='sensors')drawSensorChart()});
$('#aboutApp').addEventListener('click',()=>modal('<h3>Chiya Sathi AI Pro</h3><p>Version 2.0 frontend prototype created with HTML, CSS and JavaScript.</p><p>Included modules: AI scan simulation, farms, sensors, weather risk, soil analysis, manure planning, tasks, history, community, marketplace, expert support, learning and analytics.</p>'));

// online/offline and clock
function updateOnline(){ $('#offlineBanner').classList.toggle('show',!navigator.onLine) }
window.addEventListener('online',updateOnline);window.addEventListener('offline',updateOnline);
function updateClock(){const d=new Date();$('#clock').textContent=d.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}
setInterval(updateClock,30000);updateClock();

// init
applyTheme();applyLanguage();renderFarms();renderTasks();renderHomeTasks();renderHistory();renderDiseases();renderProducts();renderNotifications();renderCommunity();updateCounts();updateOnline();

if('serviceWorker' in navigator){window.addEventListener('load',()=>navigator.serviceWorker.register('service-worker.js').catch(()=>{}))}
