{
const $=id=>document.getElementById(id);
const ROOT=$('root');
const MES=['jan','fev','mar','abr','mai','jun','jul','ago','set','out','nov','dez'];
const PAPEL={admin:'Administrador',editor:'Pode editar',leitor:'Só vê'};
const NIVEL={leitor:0,editor:1,admin:2};
const p2=n=>String(n).padStart(2,'0');
const now=new Date();
const CUR=now.getFullYear()+'-'+p2(now.getMonth()+1);
const TODAY=CUR+'-'+p2(now.getDate());
const isMonth=k=>/^\d{4}-(0[1-9]|1[0-2])$/.test(k||'');
const EMPTY=()=>({turma:'Turma',valor:20,valores:{},ini:CUR,fim:now.getFullYear()+'-12',alunos:[],entradas:[],saidas:[],notas:[]});
function norm(s){
  s=s&&typeof s==='object'?s:EMPTY();
  ['alunos','entradas','saidas','notas'].forEach(k=>{if(!Array.isArray(s[k]))s[k]=[]});
  s.alunos.forEach(a=>{if(!a.pag||typeof a.pag!=='object')a.pag={}});
  if(!(s.valor>0))s.valor=20;
  if(!s.valores||typeof s.valores!=='object'||Array.isArray(s.valores))s.valores={};
  if(!isMonth(s.ini))s.ini=CUR;
  if(!isMonth(s.fim))s.fim=now.getFullYear()+'-12';
  if(typeof s.turma!=='string')s.turma='Turma';
  return s;
}
const HASH={'#historico':'hist','#configuracoes':'config'};
let S=EMPTY(),V=0,loaded=false,online=true,me=null,vis='login',precisaConfigurar=false;
let tab=HASH[location.hash]||'caixa',filtro='todos',busca='',undo=null,dirty=false,saving=false,tmr=null,ctx=null,histAtual=0,histFim=false,usuarios=[];
const nivel=()=>me?NIVEL[me.papel]:-1;
const podeEditar=()=>!online||nivel()>=1;
const ehAdmin=()=>!online||nivel()>=2;
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const brl=v=>(+v||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const short=v=>Number.isInteger(v)?String(v):(+v).toFixed(2).replace('.',',');
const num=t=>{t=String(t).trim().replace(/^R\$\s*/i,'');if(t.includes(','))t=t.replace(/\./g,'').replace(',','.');const n=parseFloat(t);return isFinite(n)&&n>=0?Math.round(n*100)/100:NaN};
const uid=()=>{const a=new Uint8Array(6);crypto.getRandomValues(a);return [...a].map(x=>x.toString(36).padStart(2,'0')).join('').slice(0,10)};
const dbr=d=>d?d.slice(8,10)+'/'+d.slice(5,7):'';
const mlabel=k=>MES[+k.slice(5)-1]+'/'+k.slice(2,4);
const quando=ms=>new Date(ms).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'});
const sum=arr=>Math.round(arr.reduce((s,x)=>s+(+x.valor||0),0)*100)/100;

// ---------- API ----------
async function api(path,metodo,dados){
  const opt={method:metodo||'GET',credentials:'same-origin',cache:'no-store',headers:{}};
  if(dados!==undefined){opt.headers['content-type']='application/json';opt.body=JSON.stringify(dados)}
  const r=await fetch(path,opt);
  let d=null;try{d=await r.json()}catch(e){}
  return{ok:r.ok,status:r.status,d:d||{}};
}
const msgErro=(r,padrao)=>(r&&r.d&&r.d.error&&r.d.error!=='conflict')?r.d.error:padrao||'Não deu pra conectar. Tente de novo.';

// ---------- dados ----------
function months(){
  const out=[];if(!isMonth(S.ini)||!isMonth(S.fim))return out;
  let y=+S.ini.slice(0,4),m=+S.ini.slice(5);const fy=+S.fim.slice(0,4),fm=+S.fim.slice(5);
  while((y<fy||(y===fy&&m<=fm))&&out.length<36){out.push(y+'-'+p2(m));m++;if(m>12){m=1;y++}}
  return out;
}
function valorDe(k){const v=S.valores[k];return v!=null&&isFinite(+v)?+v:S.valor}
function st(a){
  const esperado=months().filter(k=>k<=CUR).reduce((s,k)=>s+valorDe(k),0);
  const pago=Math.round(Object.values(a.pag||{}).reduce((s,v)=>s+(+v||0),0)*100)/100;
  return{pago,falta:Math.max(0,Math.round((esperado-pago)*100)/100)};
}
function totals(){
  const rows=S.alunos.map(a=>Object.assign({a},st(a)));
  const mens=Math.round(rows.reduce((s,r)=>s+r.pago,0)*100)/100;
  const extra=sum(S.entradas),gastos=sum(S.saidas);
  return{rows,mens,extra,gastos,saldo:Math.round((mens+extra-gastos)*100)/100,receber:Math.round(rows.reduce((s,r)=>s+r.falta,0)*100)/100,emdia:rows.filter(r=>!r.falta).length};
}

// ---------- telas ----------
function mostrarAuth(modo,erro){
  $('app').hidden=true;$('status').hidden=true;$('auth').hidden=false;
  const f=$('authForm');
  if(modo==='configurar'){
    $('authLead').textContent='Primeiro acesso: crie a sua conta de administrador. A chave de configuração é a senha que você cadastrou no Cloudflare como ADMIN_PASSWORD.';
    f.innerHTML='<label class="fld">Chave de configuração<input id="fChave" type="password" autocomplete="off" required></label><label class="fld">Seu nome<input id="fNome" maxlength="60" autocomplete="name" required></label><label class="fld">Usuário (pra entrar)<input id="fUsuario" maxlength="32" autocapitalize="off" spellcheck="false" autocomplete="username" required></label><label class="fld">Senha (mínimo 8 caracteres)<input id="fSenha" type="password" minlength="8" autocomplete="new-password" required></label><label class="fld">Repita a senha<input id="fSenha2" type="password" minlength="8" autocomplete="new-password" required></label><button class="pri" type="submit">Criar conta e entrar</button>';
  }else{
    $('authLead').textContent='Entre com seu usuário pra continuar.';
    f.innerHTML='<label class="fld">Usuário<input id="fUsuario" autocapitalize="off" spellcheck="false" autocomplete="username" required></label><label class="fld">Senha<input id="fSenha" type="password" autocomplete="current-password" required></label><button class="pri" type="submit">Entrar</button>';
  }
  f.dataset.modo=modo;
  $('authVoltar').hidden=!(modo==='login'&&vis==='publico');
  $('authErr').textContent=erro||'';$('authErr').hidden=!erro;
  const p=f.querySelector('input');if(p)p.focus();
}
function mostrarApp(){$('auth').hidden=true;$('app').hidden=false;$('status').hidden=false;render()}

function render(){
  document.body.classList.toggle('ro',!podeEditar());
  document.body.classList.toggle('notadmin',!ehAdmin());
  if(loaded&&((tab==='config'&&!ehAdmin())||(tab==='hist'&&!podeEditar())))tab='caixa';
  $('tabCaixa').hidden=tab!=='caixa';$('tabConfig').hidden=tab!=='config';$('tabHist').hidden=tab!=='hist';
  document.querySelectorAll('[data-act=tab]').forEach(b=>{if(b.dataset.t===tab)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});
  const ms=months();
  const T=totals();
  $('saldo').textContent=brl(T.saldo);
  $('sub').textContent=S.turma+' · mensalidade '+brl(S.valor)+(ms.some(k=>S.valores[k]!=null)?' (com valores por mês)':'')+' · '+(ms.length?mlabel(ms[0])+' a '+mlabel(ms[ms.length-1]):'defina os meses nas configurações');
  $('figs').innerHTML=[['Mensalidades',brl(T.mens)],['Outras entradas',brl(T.extra)],['Saídas',brl(T.gastos)],['A receber',brl(T.receber)],['Em dia',T.emdia+' de '+T.rows.length]].map(([l,v])=>'<div><dt>'+l+'</dt><dd>'+esc(v)+'</dd></div>').join('');
  document.querySelectorAll('[data-act=filtro]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.f===filtro)));
  const q=busca.trim().toLowerCase();
  const vis2=T.rows.filter(r=>(!q||r.a.nome.toLowerCase().includes(q))&&(filtro==='todos'||r.falta>0)).sort((x,y)=>x.a.nome.localeCompare(y.a.nome,'pt-BR'));
  const head='<thead><tr><th class="nm">Aluno</th>'+ms.map(k=>'<th class="'+(k===CUR?'cur':'')+'">'+MES[+k.slice(5)-1]+'<small>'+k.slice(2,4)+'</small>'+(S.valores[k]!=null?'<span class="mv">'+(valorDe(k)?short(valorDe(k)):'isento')+'</span>':'')+'</th>').join('')+'<th class="num">Pagou</th><th class="num">Falta</th></tr></thead>';
  let body;
  if(!vis2.length){
    const msg=!loaded?'Carregando…':!S.alunos.length?(!podeEditar()?'Nenhum aluno cadastrado ainda.':ehAdmin()?'Nenhum aluno ainda. Defina a mensalidade em Configurações e adicione os nomes no campo acima.':'Nenhum aluno ainda. Adicione os nomes no campo acima.'):filtro==='devendo'&&!q?'Ninguém devendo. Turma em dia.':'Nenhum aluno encontrado.';
    body='<tbody><tr><td class="empty" colspan="'+(ms.length+3)+'">'+msg+'</td></tr></tbody>';
  }else{
    body='<tbody>'+vis2.map(r=>{const a=r.a;return '<tr><th class="nm" scope="row"><button type="button" class="who" data-act="who" data-a="'+esc(a.id)+'">'+esc(a.nome)+(a.obs?'<span class="obs">'+esc(a.obs)+'</span>':'')+'</button></th>'+ms.map(k=>{
      const v=+a.pag[k]||0;const has=v>0;const vm=valorDe(k);const cobra=k<=CUR&&vm>0;
      const cls=has&&v>=vm?'pd':has?'pt':cobra?'due':'';
      const lab=has?(v>=vm?'pago':'parcial')+' '+brl(v):vm===0?'sem cobrança':k<=CUR?'em aberto':'ainda não venceu';
      return '<td><button type="button" class="c '+cls+'" data-act="cell" data-a="'+esc(a.id)+'" data-k="'+k+'" aria-label="'+esc(a.nome)+', '+mlabel(k)+': '+lab+'">'+(has?short(v):cobra?'—':'')+'</button></td>'}).join('')+'<td class="num">'+brl(r.pago)+'</td><td class="num '+(r.falta?'neg':'ok')+'">'+(r.falta?brl(r.falta):'em dia')+'</td></tr>'}).join('')+'</tbody>';
  }
  const foot=S.alunos.length?'<tfoot><tr><th class="nm">Total do mês</th>'+ms.map(k=>{const t=S.alunos.reduce((s,a)=>s+(+a.pag[k]||0),0);return '<td>'+(t?short(Math.round(t*100)/100):'')+'</td>'}).join('')+'<td class="num">'+brl(T.mens)+'</td><td class="num">'+brl(T.receber)+'</td></tr></tfoot>':'';
  $('ledger').innerHTML=head+body+foot;
  $('totEntradas').textContent=S.entradas.length?brl(T.extra):'';
  $('totSaidas').textContent=S.saidas.length?brl(T.gastos):'';
  $('entradas').innerHTML=movList('entradas','Nenhuma entrada extra ainda.');
  $('saidas').innerHTML=movList('saidas','Nenhuma saída lançada ainda.');
  $('notas').innerHTML=S.notas.length?S.notas.slice().sort((x,y)=>String(y.data).localeCompare(String(x.data))).map(n=>'<li><span class="d">'+esc(dbr(n.data))+'</span><span class="t">'+esc(n.texto)+'</span><button type="button" class="x edit" data-act="delNota" data-id="'+esc(n.id)+'" aria-label="Apagar anotação">×</button></li>').join(''):'<li class="empty">Nada anotado ainda.</li>';
  status();
}
function movList(key,empty){
  const arr=S[key];
  return arr.length?arr.slice().sort((x,y)=>String(y.data).localeCompare(String(x.data))).map(x=>'<li><span class="d">'+esc(dbr(x.data))+'</span><span class="t">'+esc(x.desc)+'</span><span class="v">'+brl(x.valor)+'</span><button type="button" class="x edit" data-act="delMov" data-k="'+key+'" data-id="'+esc(x.id)+'" aria-label="Remover '+esc(x.desc)+'">×</button></li>').join(''):'<li class="empty">'+empty+'</li>';
}
let msgT=null;
function status(msg){
  let t;
  if(!loaded)t='Carregando…';
  else if(!online)t='Sem servidor: alterações não são salvas';
  else if(!podeEditar())t=me?'Você só pode ver':'Somente leitura';
  else if(saving)t='Salvando…';
  else if(dirty)t='Salvando em instantes…';
  else t='Tudo salvo';
  $('stTxt').textContent=msg||t;
  if(msg){clearTimeout(msgT);msgT=setTimeout(()=>status(),4500)}
  $('undoBtn').hidden=!undo||!podeEditar();
  $('contaBtn').hidden=!online;
  $('contaBtn').textContent=me?me.nome.split(' ')[0]:'Entrar';
}

// ---------- carregar e salvar ----------
async function iniciar(){
  let r;
  try{r=await api('/api/me')}catch(e){r=null}
  if(!r||!r.ok){online=false;loaded=true;mostrarApp();return}
  me=r.d.usuario;vis=r.d.visibilidade;precisaConfigurar=r.d.precisaConfigurar;
  if(precisaConfigurar)return mostrarAuth('configurar');
  if(!me&&vis!=='publico')return mostrarAuth('login');
  await carregar();
}
async function carregar(){
  const r=await api('/api/state').catch(()=>null);
  if(r&&r.status===401){me=null;return mostrarAuth('login')}
  if(!r||!r.ok){loaded=true;mostrarApp();status(msgErro(r,'Não deu pra carregar os dados.'));return}
  S=norm(r.d.state);V=r.d.v||0;loaded=true;
  mostrarApp();
  if(tab==='config')abrirConfig();
  if(tab==='hist')carregarHist(true);
}
function save(){if(!online){status();return}dirty=true;status();clearTimeout(tmr);tmr=setTimeout(flush,900)}
async function flush(){
  if(!dirty||saving||!online||!podeEditar())return;
  saving=true;status();
  const r=await api('/api/state','PUT',{state:S,v:V}).catch(()=>null);
  saving=false;
  if(r&&r.ok){V=r.d.v;dirty=false;status();if(tab==='hist')carregarHist(true);return}
  if(r&&r.status===401){dirty=false;me=null;mostrarAuth('login','Sua sessão acabou. Entre de novo; a última mudança não foi salva.');return}
  if(r&&(r.status===409||r.status===403||r.status===400)){
    dirty=false;undo=null;const m=r.status===409?'Os dados mudaram em outro aparelho. Carreguei a versão mais nova: refaça a última mudança.':msgErro(r);
    await carregar();status(m);return;
  }
  status('Não deu pra salvar. Tentando de novo…');clearTimeout(tmr);tmr=setTimeout(flush,5000);
}
function change(fn){if(!podeEditar())return;undo=JSON.stringify(S);fn();render();save()}
function showTab(t){
  tab=t;
  try{history.replaceState(null,'',t==='config'?'#configuracoes':t==='hist'?'#historico':location.pathname+location.search)}catch(e){}
  if(t==='config')abrirConfig();
  if(t==='hist')carregarHist(true);
  render();window.scrollTo(0,0);
}

// ---------- histórico ----------
async function carregarHist(reset){
  if(!online)return;
  const antes=reset?'':($('hist').lastElementChild?.dataset.v||'');
  const r=await api('/api/historico'+(antes?'?antes='+encodeURIComponent(antes):''));
  if(!r.ok){$('hist').innerHTML='<li>'+esc(msgErro(r))+'</li>';return}
  histAtual=r.d.atual;
  const html=r.d.itens.map(it=>'<li data-v="'+it.v+'"><div class="hh"><strong>'+esc(it.quem)+'</strong><span>'+esc(quando(it.quando))+'</span><span>versão #'+it.v+(it.v===histAtual?' (atual)':'')+'</span></div><ul>'+it.mudancas.map(m=>'<li>'+esc(m)+'</li>').join('')+'</ul>'+(ehAdmin()&&it.v!==histAtual?'<div class="acts so-admin"><button type="button" class="ghost" data-act="restaurar" data-v="'+it.v+'">Restaurar esta versão</button></div>':'')+'</li>').join('');
  if(reset)$('hist').innerHTML=html||'<li>Nada foi salvo ainda.</li>';else $('hist').insertAdjacentHTML('beforeend',html);
  histFim=r.d.itens.length<30;$('histMais').hidden=histFim;
}

// ---------- configurações ----------
function abrirConfig(){fillAjustes();carregarUsuarios();document.querySelectorAll('#visOpts input').forEach(i=>{i.checked=i.value===vis})}
function fillAjustes(){$('aTurma').value=S.turma;$('aValor').value=short(S.valor);$('aIni').value=S.ini;$('aFim').value=S.fim;$('aErr').hidden=true;fillMeses()}
function fillMeses(){
  const ms=months();$('mvErr').hidden=true;
  $('meses').innerHTML=ms.length?ms.map(k=>{const has=S.valores[k]!=null;return '<label class="fld'+(has?' on':'')+'">'+mlabel(k)+'<input data-k="'+k+'" inputmode="decimal" placeholder="'+esc(short(S.valor))+'" value="'+(has?esc(short(+S.valores[k])):'')+'" aria-label="Valor de '+mlabel(k)+'"></label>'}).join(''):'<p class="hint">Defina o primeiro e o último mês acima.</p>';
}
async function carregarUsuarios(){
  if(!online)return;
  const r=await api('/api/usuarios');
  if(!r.ok){$('users').innerHTML='<tr><td>'+esc(msgErro(r))+'</td></tr>';return}
  usuarios=r.d.usuarios;
  $('users').innerHTML='<thead><tr><th>Nome</th><th>Usuário</th><th>Papel</th><th></th></tr></thead><tbody>'+usuarios.map(u=>'<tr class="'+(u.ativo?'':'off')+'"><td>'+esc(u.nome)+(me&&u.usuario===me.usuario?' (você)':'')+'</td><td>'+esc(u.usuario)+'</td><td><span class="tagp'+(u.ativo?'':' off')+'">'+(u.ativo?PAPEL[u.papel]:'Desativado')+'</span></td><td><button type="button" class="ghost" data-act="editUser" data-id="'+u.id+'">Editar</button></td></tr>').join('')+'</tbody>';
}
function userModal(id){
  const u=usuarios.find(x=>x.id===id);if(!u)return;const eu=me&&u.usuario===me.usuario;
  openModal(u.nome,'<p class="mini">Usuário: '+esc(u.usuario)+'</p><label class="fld">Nome<input id="mUNome" maxlength="60" value="'+esc(u.nome)+'"></label>'+(eu?'':'<label class="fld">Papel<select id="mUPapel">'+Object.keys(PAPEL).map(p=>'<option value="'+p+'"'+(p===u.papel?' selected':'')+'>'+PAPEL[p]+'</option>').join('')+'</select></label><label class="opt"><input type="checkbox" id="mUAtivo"'+(u.ativo?' checked':'')+'><div><b>Acesso ativo</b><span>Desmarque pra tirar o acesso. A pessoa sai na hora de todos os aparelhos.</span></div></label>')+'<label class="fld">Nova senha (deixe em branco pra manter)<input id="mUSenha" type="password" minlength="8" autocomplete="new-password"></label><p class="err" id="mUErr" hidden></p><div class="acts"><button type="button" class="pri" data-act="mUSalvar" data-def>Salvar</button><button type="button" class="ghost" data-act="mFechar">Cancelar</button></div>',{t:'user',id,eu});
}
function contaModal(){
  openModal(me.nome,'<p class="mini">Usuário '+esc(me.usuario)+' · '+PAPEL[me.papel]+'</p><form id="senhaForm" style="display:grid;gap:12px"><label class="fld">Senha atual<input id="mAtual" type="password" autocomplete="current-password"></label><label class="fld">Nova senha (mínimo 8)<input id="mNova" type="password" minlength="8" autocomplete="new-password"></label><label class="fld">Repita a nova senha<input id="mNova2" type="password" minlength="8" autocomplete="new-password"></label><p class="err" id="mSErr" hidden></p><div class="acts"><button type="submit" class="btn">Trocar senha</button></div></form><div class="acts"><button type="button" class="danger" data-act="sair">Sair</button><button type="button" class="ghost" data-act="mFechar">Fechar</button></div>',{t:'conta'});
}

// ---------- janelas ----------
function openModal(title,html,c){ctx=c;$('mTitle').textContent=title;$('mBody').innerHTML=html;$('modal').hidden=false;const f=$('mBody').querySelector('input,textarea,button');if(f){f.focus();if(f.select&&f.type!=='password')f.select()}}
function closeModal(){$('modal').hidden=true;ctx=null}
function cellModal(id,k){
  const a=S.alunos.find(x=>x.id===id);if(!a)return;const v=a.pag[k];const vm=valorDe(k);
  openModal(a.nome+' · '+mlabel(k),'<p class="mini">Mensalidade deste mês: '+(vm?brl(vm):'sem cobrança')+'</p><label class="fld">Valor pago (R$)<input id="mValor" inputmode="decimal" autocomplete="off" value="'+esc(short(v!=null?+v:vm))+'"></label><div class="acts">'+(vm?'<button type="button" class="pri" data-act="mPago">Pagou '+brl(vm)+'</button>':'')+'<button type="button" class="btn" data-act="mSalvar" data-def>Salvar valor</button>'+(v!=null?'<button type="button" class="danger" data-act="mRemover">Tirar pagamento</button>':'')+'<button type="button" class="ghost" data-act="mFechar">Cancelar</button></div><p class="hint">Pagou só uma parte? Digite o valor e toque em Salvar valor. Pagou adiantado? Registre no mês que ele cobre.</p>',{t:'cell',id,k});
}
function alunoModal(id){
  const a=S.alunos.find(x=>x.id===id);if(!a)return;const s=st(a);
  openModal(a.nome,'<p class="mini">Pagou '+brl(s.pago)+' · '+(s.falta?'falta '+brl(s.falta):'em dia')+'</p><label class="fld">Nome<input id="mNome" autocomplete="off" maxlength="80" value="'+esc(a.nome)+'"></label><label class="fld">Anotação sobre o aluno<textarea id="mObs" rows="3" maxlength="500">'+esc(a.obs||'')+'</textarea></label><div class="acts"><button type="button" class="pri" data-act="mAlunoSalvar" data-def>Salvar</button><button type="button" class="danger" data-act="mAlunoDel">Remover aluno</button><button type="button" class="ghost" data-act="mFechar">Cancelar</button></div>',{t:'aluno',id,armed:false});
}
function resumo(){
  const T=totals();
  const dev=T.rows.filter(r=>r.falta).sort((x,y)=>x.a.nome.localeCompare(y.a.nome,'pt-BR'));
  let t='Caixa da '+S.turma+' — '+dbr(TODAY)+'/'+TODAY.slice(0,4)+'\nSaldo: '+brl(T.saldo)+'\nMensalidades '+brl(T.mens)+' · outras entradas '+brl(T.extra)+' · saídas '+brl(T.gastos)+'\n';
  t+=dev.length?'\nEm aberto:\n'+dev.map(r=>'• '+r.a.nome+': '+brl(r.falta)).join('\n'):'\nTodo mundo em dia!';
  return t;
}
async function copiar(){
  const t=resumo();
  try{await navigator.clipboard.writeText(t);status('Resumo copiado. É só colar no grupo.')}
  catch(e){openModal('Resumo da turma','<textarea id="mCopy" rows="9" readonly>'+esc(t)+'</textarea><p class="hint">Selecione o texto e copie.</p><div class="acts"><button type="button" class="ghost" data-act="mFechar">Fechar</button></div>',{t:'copy'})}
}
function backup(){
  const blob=new Blob([JSON.stringify(S,null,2)],{type:'application/json'});
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download='caixa-turma-'+TODAY+'.json';
  document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500);
}
function erroEm(id,m){$(id).textContent=m;$(id).hidden=!m}

// ---------- cliques ----------
ROOT.addEventListener('click',async e=>{
  if(e.target.id==='modal'){closeModal();return}
  const b=e.target.closest('[data-act]');if(!b)return;
  const act=b.dataset.act;
  if(act==='filtro'){filtro=b.dataset.f;render();return}
  if(act==='copiar'){copiar();return}
  if(act==='mFechar'){closeModal();return}
  if(act==='tab'){showTab(b.dataset.t);return}
  if(act==='histMais'){carregarHist(false);return}
  if(act==='authVoltar'){carregar();return}
  if(act==='conta'){if(me)contaModal();else mostrarAuth('login');return}
  if(act==='sair'){
    closeModal();await api('/api/sair','POST',{}).catch(()=>null);
    me=null;undo=null;dirty=false;S=EMPTY();loaded=false;tab='caixa';
    if(vis==='publico')carregar();else mostrarAuth('login');
    return;
  }
  if(act==='undo'){if(!undo||!podeEditar())return;S=JSON.parse(undo);undo=null;render();save();return}
  if(!podeEditar())return;
  if(act==='cell')cellModal(b.dataset.a,b.dataset.k);
  else if(act==='who')alunoModal(b.dataset.a);
  else if(act==='backup')backup();
  else if(act==='delMov'){const k=b.dataset.k;if(k==='entradas'||k==='saidas')change(()=>{S[k]=S[k].filter(x=>x.id!==b.dataset.id)})}
  else if(act==='delNota')change(()=>{S.notas=S.notas.filter(x=>x.id!==b.dataset.id)});
  else if(act==='limparMeses'){change(()=>{months().forEach(k=>{delete S.valores[k]})});fillMeses();status('Todos os meses voltaram pra mensalidade padrão')}
  else if(act==='editUser')userModal(+b.dataset.id);
  else if(act==='restaurar'){
    if(b.dataset.armed!=='1'){b.dataset.armed='1';b.textContent='Toque de novo pra confirmar';return}
    if(dirty)await flush();
    const r=await api('/api/restaurar','POST',{v:+b.dataset.v,atual:histAtual});
    if(r.ok){await carregar();status('Versão #'+b.dataset.v+' restaurada')}
    else{status(r.status===409?'Alguém salvou nesse meio tempo. Atualizei o histórico; tente de novo.':msgErro(r));carregarHist(true)}
  }
  else if(ctx&&ctx.t==='user'&&act==='mUSalvar'){
    const dados={id:ctx.id,nome:$('mUNome').value.trim()};
    if(!ctx.eu){dados.papel=$('mUPapel').value;dados.ativo=$('mUAtivo').checked}
    const senha=$('mUSenha').value;if(senha)dados.senha=senha;
    b.disabled=true;const r=await api('/api/usuarios','PUT',dados);b.disabled=false;
    if(!r.ok){erroEm('mUErr',msgErro(r));return}
    const eu=ctx.eu;closeModal();carregarUsuarios();
    if(eu&&dados.nome)me.nome=dados.nome;
    status('Usuário atualizado');
  }
  else if(ctx&&ctx.t==='cell'&&/^m(Pago|Salvar|Remover)$/.test(act)){
    const {id,k}=ctx;let v=null;
    if(act==='mPago')v=valorDe(k);
    else if(act==='mSalvar'){v=num($('mValor').value);if(isNaN(v)){$('mValor').focus();$('mValor').style.borderColor='var(--red)';return}}
    closeModal();
    change(()=>{const a=S.alunos.find(x=>x.id===id);if(!a)return;if(v===null||v===0)delete a.pag[k];else a.pag[k]=v});
  }
  else if(ctx&&ctx.t==='aluno'&&act==='mAlunoSalvar'){
    const nome=$('mNome').value.trim(),obs=$('mObs').value.trim(),id=ctx.id;if(!nome){$('mNome').focus();return}
    closeModal();change(()=>{const a=S.alunos.find(x=>x.id===id);if(a){a.nome=nome;a.obs=obs}});
  }
  else if(ctx&&ctx.t==='aluno'&&act==='mAlunoDel'){
    if(!ctx.armed){ctx.armed=true;b.textContent='Toque de novo pra confirmar';return}
    const id=ctx.id;closeModal();change(()=>{S.alunos=S.alunos.filter(x=>x.id!==id)});
  }
});
ROOT.addEventListener('keydown',e=>{
  if($('modal').hidden)return;
  if(e.key==='Escape'){closeModal();return}
  if(e.key==='Enter'&&e.target.tagName==='INPUT'&&!e.target.closest('form')){e.preventDefault();const d=$('mBody').querySelector('[data-def]');if(d)d.click()}
});

// ---------- formulários ----------
$('authForm').addEventListener('submit',async e=>{
  e.preventDefault();
  const f=e.target,btn=f.querySelector('button[type=submit]');
  let r;
  if(f.dataset.modo==='configurar'){
    if($('fSenha').value!==$('fSenha2').value){erroEm('authErr','As duas senhas não são iguais.');return}
    btn.disabled=true;
    r=await api('/api/configurar','POST',{chave:$('fChave').value,nome:$('fNome').value,usuario:$('fUsuario').value,senha:$('fSenha').value}).catch(()=>null);
  }else{
    btn.disabled=true;
    r=await api('/api/login','POST',{usuario:$('fUsuario').value,senha:$('fSenha').value}).catch(()=>null);
  }
  btn.disabled=false;
  if(!r||!r.ok){erroEm('authErr',msgErro(r));const s=$('fSenha');if(s){s.value='';s.focus()}return}
  const m=await api('/api/me');me=m.d.usuario;vis=m.d.visibilidade;precisaConfigurar=false;
  loaded=false;await carregar();status('Olá, '+me.nome.split(' ')[0]+'!');
});
$('mBody').addEventListener('submit',async e=>{
  if(e.target.id!=='senhaForm')return;
  e.preventDefault();
  if($('mNova').value!==$('mNova2').value){erroEm('mSErr','As duas senhas novas não são iguais.');return}
  const r=await api('/api/senha','POST',{atual:$('mAtual').value,nova:$('mNova').value});
  if(!r.ok){erroEm('mSErr',msgErro(r));return}
  closeModal();status('Senha trocada. Os outros aparelhos foram desconectados.');
});
$('addForm').addEventListener('submit',e=>{
  e.preventDefault();
  const nomes=$('novoNome').value.split(/[,;\n]/).map(s=>s.trim().slice(0,80)).filter(Boolean);if(!nomes.length)return;
  $('novoNome').value='';
  change(()=>{nomes.forEach(n=>S.alunos.push({id:uid(),nome:n,obs:'',pag:{}}))});
  $('novoNome').focus();
});
$('busca').addEventListener('input',e=>{busca=e.target.value;render()});
function bindMov(form,key,pre,msg){
  $(pre+'Data').value=TODAY;
  $(form).addEventListener('submit',e=>{
    e.preventDefault();
    const desc=$(pre+'Desc').value.trim().slice(0,120),valor=num($(pre+'Valor').value),data=$(pre+'Data').value||TODAY;
    if(!desc||!(valor>0)){erroEm(pre+'Err',!desc?msg:'Digite um valor, por exemplo 12,50.');return}
    erroEm(pre+'Err','');$(pre+'Desc').value='';$(pre+'Valor').value='';$(pre+'Data').value=TODAY;
    change(()=>{S[key].push({id:uid(),data,desc,valor})});
  });
}
bindMov('entradaForm','entradas','e','Diga de onde veio o dinheiro.');
bindMov('saidaForm','saidas','s','Descreva o que foi comprado.');
$('notaForm').addEventListener('submit',e=>{
  e.preventDefault();
  const texto=$('nTexto').value.trim().slice(0,2000);if(!texto)return;
  $('nTexto').value='';
  change(()=>{S.notas.push({id:uid(),data:TODAY,texto})});
});
$('ajForm').addEventListener('submit',e=>{
  e.preventDefault();
  const turma=$('aTurma').value.trim().slice(0,60)||'Turma',valor=num($('aValor').value),ini=$('aIni').value.trim(),fim=$('aFim').value.trim();
  let err='';
  if(!(valor>0))err='A mensalidade padrão precisa ser um valor maior que zero, por exemplo 20 ou 25,50.';
  else if(!isMonth(ini)||!isMonth(fim))err='Use o formato ano-mês, por exemplo 2027-02.';
  else if(ini>fim)err='O primeiro mês precisa vir antes do último.';
  if(err){erroEm('aErr',err);return}
  erroEm('aErr','');
  change(()=>{S.turma=turma;S.valor=valor;S.ini=ini;S.fim=fim});
  fillMeses();status('Configurações salvas');
});
$('mesForm').addEventListener('submit',e=>{
  e.preventDefault();
  const novos={};let bad=null;
  $('meses').querySelectorAll('input[data-k]').forEach(i=>{const t=i.value.trim();if(!t)return;const n=num(t);if(isNaN(n)){bad=bad||i;i.style.borderColor='var(--red)'}else novos[i.dataset.k]=n});
  if(bad){erroEm('mvErr','Algum valor não é um número. Use, por exemplo, 25 ou 22,50.');bad.focus();return}
  erroEm('mvErr','');
  change(()=>{months().forEach(k=>{delete S.valores[k]});Object.assign(S.valores,novos)});
  fillMeses();status('Valores por mês salvos');
});
$('userForm').addEventListener('submit',async e=>{
  e.preventDefault();
  const btn=e.target.querySelector('button');btn.disabled=true;
  const r=await api('/api/usuarios','POST',{nome:$('uNome').value,usuario:$('uUsuario').value,papel:$('uPapel').value,senha:$('uSenha').value});
  btn.disabled=false;
  if(!r.ok){erroEm('uErr',msgErro(r));return}
  erroEm('uErr','');['uNome','uUsuario','uSenha'].forEach(i=>{$(i).value=''});
  carregarUsuarios();status('Usuário criado. Passe o usuário e a senha inicial pra pessoa.');
});
$('visOpts').addEventListener('change',async e=>{
  const novo=e.target.value;const r=await api('/api/config','PUT',{visibilidade:novo});
  if(r.ok){vis=novo;status(novo==='publico'?'Agora qualquer pessoa com o link pode ver':'Agora só quem tem usuário pode ver')}
  else{status(msgErro(r));document.querySelectorAll('#visOpts input').forEach(i=>{i.checked=i.value===vis})}
});
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});
iniciar();
}
