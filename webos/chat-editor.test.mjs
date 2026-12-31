import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {createSolidCraftEditor,solidcraftServer,connectSolidCraft} from './chat-editor.mjs';

const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const initial = new Uint8Array([1,2,3]);
const original = 'Documents/Plate.sc';
const copy = 'Documents/Copy.sc';
const execute = {name:'execute',arguments:{command:'sketch.create',params:{plane:'XY'}}};
const signal = () => new AbortController().signal;
const check = () => {};
const env = process.env;
const shared = env.CRAFT_MCP && env.CRAFT_STORAGE && env.SOLIDCRAFT_TOOLS;

function fixture(path = null) {
  const controller = new AbortController(), parent = new EventTarget(), win = new EventTarget();
  parent.location = {origin:'https://fixture.invalid'};
  const frame = {ownerDocument:{defaultView:parent},contentWindow:win,contentDocument:{}};
  const state = {ownerId:'owner',workspaceId:'workspace',sessionId:'session',instanceId:'window',
    generation:'b'.repeat(32),documentId:'7',revision:'1',resourceId:path || 'draft:7',path,
    sha256:path && hash(initial),acceptedRevision:path && 'file.1',humanGeneration:0};
  const live = {...state};
  const hooks = {before:check,refresh:check,admit:()=>true,release:check};
  const calls = [],acks = [],writes = [];
  const files = {check,version:async () => ({...live})};
  const native = {assertLive:check,
    captureSessionSave:async target => ({...target,generation:state.generation,ticket:'1',bytes:new Uint8Array([4,5,6]).buffer}),
    acknowledge:async (request,result) => {
      acks.push(result.outcome);
      return {...request,adopted:result.outcome === 'written'};
    }};
  const deps = {frame,files,native,state:()=>state,authorize:(...a)=>hooks.admit(...a),refresh:()=>hooks.refresh(),
    save:async p => {writes.push(p);return hooks.save(p);}};
  win.postMessage = (packet,origin) => queueMicrotask(() => {
    hooks.before(packet);
    const gate = win.__webosSolidCommit;
    const project = {documentId:live.documentId,revision:live.revision};
    let status = 'document-changed';
    if (gate && live.revision === packet.revision && live.documentId === packet.documentId) {
      try {
        if (gate(packet)) {
          calls.push(JSON.parse(packet.input));
          status = 'ok';
          if (calls.at(-1).name === 'execute') state.revision = project.revision = live.revision = String(BigInt(state.revision)+1n);
        }
      } catch { /* WASM treats a thrown check as a refused admission */ }
    }
    hooks.release(gate,packet);
    const data = {...packet,type:packet.type+'-result',status,projectState:project,result:{content:[{type:'text',text:'{}'}]}};
    parent.dispatchEvent(Object.assign(new Event('message'),{source:win,origin,data}));
  });
  const editor = createSolidCraftEditor(deps);
  const start = async () => {
    const writer = await editor.openWriter(controller.signal,()=>true,check);
    return (input=execute,candidate={},guard=check) => writer.write('solidcraft-mcp',input,candidate,guard);
  };
  return {controller,state,live,hooks,calls,writes,files,native,acks,start,deps};
}

test('exact one-use gate, immutable dispatch and duplicate candidate',async () => {
  const f = fixture(), write = await f.start(), c = {};
  let altered,duplicate;
  f.hooks.before = p => { altered = f.deps.frame.contentWindow.__webosSolidCommit({...p,input:'{}'}); };
  f.hooks.release = (gate,p) => { duplicate = gate(p); };
  assert.equal((await write(execute,c)).revision,'2');
  assert.equal(altered,false);
  assert.equal(duplicate,false);
  assert.equal((await write(execute,c)).applied,false);
  assert.equal(f.calls.length,1);
  assert.equal((await write({name:'measure',arguments:{}})).revision,'2');
  assert.equal(f.calls.length,2);
});

for (const field of ['workspaceId','ownerId','instanceId','sessionId','documentId','resourceId','generation','humanGeneration','revision']) {
  test('commit rechecks '+field,async () => {
    const f = fixture(), write = await f.start();
    f.hooks.before = () => { f.state[field] += '1'; };
    assert.equal((await write()).applied,false);
    assert.equal(f.calls.length,0);
  });
}

test('native revision after human undo, second document and cancelled queue',async () => {
  for (const change of [f=>f.live.revision='3',f=>f.live.documentId='9',f=>f.controller.abort(),
    f=>f.deps.frame.contentDocument={}]) {
    const f = fixture(), write = await f.start();
    f.hooks.before = () => change(f);
    assert.equal((await write()).applied,false);
    assert.equal(f.calls.length,0);
    assert.equal('__webosSolidCommit' in f.deps.frame.contentWindow,false);
  }
});

test('input changed during authorization and per-call cancellation fail closed',async () => {
  const f = fixture(), write = await f.start(), request = structuredClone(execute);
  f.hooks.admit = () => {request.arguments.params.plane = 'XZ';return true;};
  assert.equal((await write(request)).applied,false);
  const g = fixture(), send = await g.start(), cancel = new AbortController();
  g.hooks.before = () => cancel.abort();
  assert.equal((await send(execute,{},()=>cancel.signal.throwIfAborted())).applied,false);
  assert.deepEqual([...f.calls,...g.calls],[]);
});

test('a version or digest change invalidates the writer independently',async () => {
  for (const key of ['sha256','acceptedRevision']) {
    const f = fixture(original), write = await f.start();
    f.live[key] += '1';
    assert.equal((await write()).applied,false);
    assert.equal(f.calls.length,0);
  }
});

test('host paths never reach capture, cancelled capture retires the pending ticket',async () => {
  const f = fixture(original), write = await f.start();
  for (const path of ['/tmp/x.sc','a/../x.sc','a//b.sc','C:\\x.sc','https://x.sc','evil.step'])
    assert.equal((await write({name:'save',arguments:{path}})).isError,true);
  f.hooks.before = () => f.controller.abort();
  assert.equal((await write({name:'save',arguments:{path:copy}})).applied,false);
  assert.deepEqual(f.acks,['failed']);
  assert.equal(f.writes.length,0);
});

test('unconfirmed adoption is never reported saved or retried',async () => {
  const f = fixture(original), write = await f.start();
  let reread = 0;
  f.hooks.save = async () => {
    f.files.version = async () => { reread++; return f.live; };
    return {error:Error('conflict')};
  };
  const save = {name:'save',arguments:{}};
  await assert.rejects(write(save),{outcome:'unknown'});
  assert.equal((await write(save)).applied,false);
  assert.equal(f.writes.length,1);
  assert.equal(reread,1);
});

test('pinned account storage checks previous revision, digest, create-only and adoption',
  {skip:!env.CRAFT_STORAGE},async () => {
  const {createCraftStorage} = await import(pathToFileURL(env.CRAFT_STORAGE));
  for (const mode of ['same','copy','duplicate','revision','digest','uncertain','lost','blank']) {
    const f = fixture(mode === 'blank' ? null : original);
    const target = mode === 'same' || ['revision','digest','uncertain'].includes(mode) ? original : copy;
    const files = new Map([[original,{data:initial,sha256:hash(initial),acceptedRevision:'file.1'}]]);
    if (mode === 'duplicate') files.set(copy,files.get(original));
    const attempts = [];
    Object.assign(f.files,{
      version:async path => files.get(path),
      read:async path => files.get(path),
      async write(path,blob,expected,options) {
        attempts.push([path,expected,options.previousRevision]);
        const old = files.get(path);
        if (mode === 'revision') old.acceptedRevision = 'file.2';
        if (mode === 'digest') old.sha256 = 'a'.repeat(64);
        if (old ? expected !== old.sha256 || old.acceptedRevision !== options.previousRevision : expected !== null)
          throw Error('conflict');
        const data = new Uint8Array(await blob.arrayBuffer());
        const result = {data,sha256:hash(data),acceptedRevision:'next.1'};
        files.set(path,result);
        return result;
      }
    });
    const storage = createCraftStorage({name:'SolidCraft',extension:'.sc',trackRevision:true,files:f.files,
      valid:()=>true,operations:{begin:()=>({current:()=>true,claimDocument:()=>true,setDocument:()=>true,finish:check,signal:signal()})}});
    if (mode === 'blank') storage.attachBlank(f.state);
    else await storage.open(f.state,async()=>f.state);
    f.hooks.save = async packet => {
      const binding = await storage.save(packet,async (request,status) => {
        const receipt = await f.native.acknowledge(request,status);
        if (mode === 'lost') throw Error('Receipt lost after durable write');
        return mode === 'uncertain' ? {...receipt,ticket:'99'} : receipt;
      });
      Object.assign(f.state,binding,{resourceId:binding.path});
      return {binding};
    };
    const send = await f.start();
    const result = send({name:'save',arguments:{path:target}});
    if (['duplicate','revision','digest','uncertain','lost'].includes(mode)) await assert.rejects(result,{outcome:'unknown'});
    else assert.equal((await result).savedPath,target);
    assert.deepEqual(attempts,[[target,target === original ? hash(initial) : null,target === original ? 'file.1' : undefined]]);
    if (mode === 'duplicate') assert.equal(hash(files.get(copy).data),hash(initial));
    if (target === copy) assert.equal(hash(files.get(original).data),hash(initial));
    if (mode === 'uncertain' || mode === 'lost') {
      assert.equal(storage.inspect().pending,'unknown');
      assert.equal((await f.files.version(target)).sha256,hash(new Uint8Array([4,5,6])));
      assert.equal((await send({name:'save',arguments:{path:target}})).applied,false);
      assert.equal(attempts.length,1);
    }
  }
});

test('pinned craft-chat performs a writer grant through connectSolidCraft',
  {skip:!env.CRAFT_CHAT},async () => {
  const {bindCraftChat} = await import(pathToFileURL(env.CRAFT_CHAT));
  const f = fixture(), scope = f.state;
  let bridge,grant,finished = 0;
  const host = {signal:signal(),w:{ownerSub:scope.ownerId,app:'solidcraft'},
    commands:{documentToken:()=> 'window',bindDocument:()=>check,register(){assert.fail("A private writer must not be registered");}},
    connectCraft(value){bridge=value;return check;},claimCraftReview:()=>grant};
  const session = {valid:()=>true,signal:signal()};
  const conn = connectSolidCraft({...f.deps,bindCraftChat,host,element:new EventTarget(),signal:host.signal,valid:()=>true,
    identity:()=>scope,context:{owner:scope.ownerId,valid:()=>true,files:f.files},
    storage:{inspect:()=>({identity:{generation:scope.generation,documentId:scope.documentId},binding:null})},
    accountSession:{observe:check,snapshot:()=>({revision:Number(scope.revision)}),
      currentProject:()=>({...scope,available:true,capturable:true})}});
  const offer = await bridge.capture();
  await bridge.openWriter(offer,session,signal());
  grant = {writer:session,check,finish:()=>finished++};
  assert.equal((await bridge.mcp(execute,signal())).revision,'2');
  assert.equal(finished,1);
  assert.deepEqual(f.calls,[execute]);
  f.live.revision=scope.revision='3';
  const stale=await bridge.mcp(execute,signal());
  assert.equal(stale.applied,false);
  assert.equal(stale.status,'document-changed');
  assert.equal(finished,2);
  assert.deepEqual(f.calls,[execute]);
  assert.equal((await bridge.mcp(inspect,signal())).revision,'3');
  assert.equal(finished,3);
  assert.deepEqual(f.calls,[execute,inspect]);
  conn.dispose();
});

test('generated tools survive shared craftServer dispatch, explicit links and fresh open',
  {skip:!shared},async () => {
  const {appServer:craftServer} = await import(pathToFileURL(env.CRAFT_MCP));
  const tools = JSON.parse(await readFile(env.SOLIDCRAFT_TOOLS,'utf8'));
  const f = fixture(), write = await f.start();
  let current,opened=0;
  const server = solidcraftServer(craftServer,tools,{linked:()=>current,
    async open(path) { return current={link:'link'+(++opened),window:opened,app:'solidcraft',path}; },
    call:(_,name,args)=>write({name,arguments:args})});
  const call = (name,args,link) => server({method:'tools/call',params:{name,arguments:args},link},signal());
  assert.deepEqual(await server({method:'tools/list'},signal()),{result:{tools}});
  assert.equal(tools.length,8);
  assert.equal((await call('open',{path:'../x.sc'})).result.isError,true);
  assert.equal((await call('new_design',{})).link,'link1');
  assert.equal((await call('execute',execute.arguments,'link1')).result.isError,false);
  assert.equal((await call('execute',execute.arguments,'old')).result.isError,true);
  assert.equal((await call('open',{path:original},'link1')).result.isError,true);
  current = null;
  assert.equal((await call('open',{path:original})).link,'link2');
  assert.equal((await call('execute',execute.arguments,'link1')).result.isError,true);
  assert.equal((await call('batch',{commands:[]},'link2')).result.isError,true);
  assert.deepEqual(f.calls,[execute]);
});

test('new_design keeps the explicit title separate from a path and checks the opened design',
  {skip:!shared},async () => {
  const {appServer} = await import(pathToFileURL(env.CRAFT_MCP));
  const tools = JSON.parse(await readFile(env.SOLIDCRAFT_TOOLS,'utf8'));
  const requested = '桜 — Harbor 7';
  let current = null, calls = 0;
  const server = solidcraftServer(appServer,tools,{linked:()=>current,
    async open(path,stop,designName) {
      calls++;
      assert.equal(path,null);
      assert.equal(stop.aborted,false);
      assert.equal(designName,requested);
      return current={link:'identified',window:'8',app:'solidcraft',path,designName:calls===1?'wrong':designName};
    }
  });
  const call = args => server({method:'tools/call',params:{name:'new_design',arguments:args},link:null},signal());
  for (const name of ['',' ','..',' a','x/y','x\\y','x:y','x\u202e','\u0000','x'.repeat(241),'🌸'.repeat(61),null,0])
    assert.ok((await call({name})).result.isError);
  assert.ok((await call({name:requested,path:'Bad.sc'})).result.isError);
  assert.equal(calls,0);
  assert.ok((await call({name:requested})).result.isError);
  current=null;
  const reply=await call({name:requested});
  assert.equal(reply.link,'identified');
  assert.deepEqual(JSON.parse(reply.result.content[0].text),{name:requested,path:null});
  assert.equal(calls,2);
});

test('concurrent writes cannot queue behind an admission or reuse a refused candidate',async () => {
  const f = fixture(), send = await f.start();
  const token = {}, other = {};
  const pending = Promise.withResolvers();
  f.hooks.admit = () => pending.promise;
  const first = send(execute,token);
  assert.equal((await send(execute,other)).applied,false);
  pending.resolve(false);
  assert.equal((await first).applied,false);
  f.hooks.admit = () => true;
  assert.equal((await send(execute,token)).applied,false);
  assert.equal((await send(execute,other)).applied,false);
  assert.equal(f.calls.length,0);
});

test('lost confirmation after commit cannot lead to replay',async () => {
  const f = fixture(), send = await f.start();
  f.hooks.release = () => f.controller.abort();
  await assert.rejects(send(),{outcome:'unknown'});
  assert.equal((await send()).applied,false);
  assert.deepEqual(f.calls,[execute]);
});

test('a mismatched saved digest or changed Files version cannot confirm a save',async () => {
  for (const mismatch of ['bytes','version']) {
    const f = fixture(original), send = await f.start();
    f.hooks.save = async packet => {
      const binding = {path:copy,sha256:mismatch === 'bytes' ? hash(initial) : hash(new Uint8Array(packet.bytes)),acceptedRevision:'copy.1'};
      Object.assign(f.state,binding,{resourceId:binding.path});
      f.files.version = async () => ({...binding,acceptedRevision:mismatch === 'version' ? 'copy.2' : 'copy.1'});
      return {binding};
    };
    await assert.rejects(send({name:'save',arguments:{path:copy}}),{outcome:'unknown'});
    assert.equal(f.writes.length,1);
  }
});

test('an independent Save As defeats the queued action and cannot impersonate an adopted copy',async () => {
  const f = fixture(original), send = await f.start();
  f.hooks.before = () => Object.assign(f.state,{path:copy,resourceId:copy});
  assert.equal((await send()).applied,false);
  assert.equal(f.calls.length,0);
  const g = fixture(original), save = await g.start();
  g.hooks.save = async packet => {
    const binding = {path:copy,sha256:hash(new Uint8Array(packet.bytes)),acceptedRevision:'copy.1'};
    g.files.version = async () => binding;
    Object.assign(g.state,binding,{path:'Human.sc',resourceId:'Human.sc'});
    return {binding};
  };
  await assert.rejects(save({name:'save',arguments:{path:copy}}),{outcome:'unknown'});
  assert.equal(g.writes.length,1);
});

test('a queued permit expires even if the timer has not fired',async t => {
  const f = fixture(), send = await f.start();
  const deadline = performance.now()+60000;
  f.hooks.before = () => t.mock.method(performance,'now',()=>deadline);
  assert.equal((await send()).applied,false);
  assert.equal(f.calls.length,0);
});

const inspect={name:'inspect_design',arguments:{}};

test('only a fresh read follows a human edit, and stale actions stay spent',async () => {
  const f=fixture(original),write=await f.start(),candidate={};
  f.live.revision=f.state.revision='2';
  f.state.humanGeneration++;
  assert.equal((await write(execute,candidate)).applied,false);
  assert.equal((await write({name:'save',arguments:{path:copy}})).applied,false);
  assert.equal(f.writes.length,0);
  assert.equal((await write(inspect)).revision,'2');
  assert.equal((await write(execute,candidate)).applied,false);
  assert.equal((await write()).revision,'3');
  assert.deepEqual(f.calls,[inspect,execute]);
});

test('even a fresh inspection cannot move across a different resource or owner',async () => {
  for (const key of ['workspaceId','ownerId','instanceId','sessionId','documentId','generation','acceptedRevision','sha256']) {
    const f=fixture(original),write=await f.start();
    f.live.revision=f.state.revision='2';
    f.state[key]+='1';
    assert.equal((await write(inspect)).applied,false,key);
    assert.equal(f.calls.length,0,key);
  }
});

test('a denied inspection cannot advance a stale writer',async () => {
  const f=fixture(original),write=await f.start();
  f.state.humanGeneration++;
  f.hooks.admit=()=>false;
  assert.equal((await write(inspect)).applied,false);
  f.hooks.admit=()=>true;
  assert.equal((await write()).applied,false);
  assert.equal(f.calls.length,0);
});

for (const stage of ['authorize','refresh','version','capture']) {
  test('human edit during '+stage+' keeps the link for a fresh inspection only',async () => {
    const f=fixture(original),write=await f.start(),grant={};
    const edit=()=>{
      f.live.revision=f.state.revision='2';
      f.state.humanGeneration++;
    };
    const once=(obj,key)=>{
      const original=obj[key];
      obj[key]=async (...args)=>{
        obj[key]=original;
        const value=await original(...args);
        edit();
        return value;
      };
    };
    if(stage==='authorize') once(f.hooks,'admit');
    if(stage==='refresh') once(f.hooks,'refresh');
    if(stage==='version') once(f.files,'version');
    if(stage==='capture') once(f.native,'captureSessionSave');
    const request=stage==='capture'?{name:'save',arguments:{path:copy}}:execute;
    const stale=await write(request,grant);
    assert.equal(stale.status,'document-changed');
    assert.equal(stale.applied,false);
    assert.equal((await write()).applied,false);
    assert.deepEqual(f.calls,[]);
    assert.deepEqual(f.writes,[]);
    assert.deepEqual(f.acks,stage==='capture'?['failed']:[]);
    assert.equal((await write(inspect)).isError,false);
    assert.equal((await write(request,grant)).applied,false);
    assert.equal((await write()).revision,'3');
    assert.deepEqual(f.calls,[inspect,execute]);
  });
}

test('a simultaneous edit cannot mask a failed pin, a changed owner or a revoked grant',async () => {
  for (const cause of ['pin','owner','revoked','io']) {
    const f=fixture(original),write=await f.start();
    let ok=true;
    const old=f.files.version;
    f.files.version=async ()=>{
      f.files.version=old;
      f.state.humanGeneration++;
      if(cause==='owner') f.state.ownerId='another';
      if(cause==='revoked') ok=false;
      if(cause==='io') throw Error('offline');
      return {...f.live,acceptedRevision:cause==='pin'?'other':f.live.acceptedRevision};
    };
    assert.equal((await write(execute,{},()=>assert.ok(ok))).applied,false);
    f.state.ownerId='owner';
    assert.equal((await write(inspect)).applied,false,cause);
    assert.deepEqual(f.calls,[]);
  }
});

test('a cancelled call during a successful pin check leaves the exact writer available',async () => {
  for(const race of ['command','writer','pin','identity','frame']) {
    const f=fixture(original), command = new AbortController();
    const writer = await createSolidCraftEditor(f.deps).openWriter(f.controller.signal,()=>true,check);
    const old = f.files.version, spent = {};
    f.files.version=async (...args)=>{
      f.files.version=old;
      command.abort();
      if(race==='writer') f.controller.abort();
      if(race==='identity') f.state.sessionId='another';
      if(race==='frame') f.deps.frame.contentDocument={};
      if(race==='pin') return {...f.live,acceptedRevision:'file.2'};
      return old(...args);
    };
    const refused=await writer.write('solidcraft-mcp',execute,spent,()=>command.signal.throwIfAborted(),command.signal);
    assert.equal(refused.applied,false);
    f.state.sessionId='session';
    assert.equal((await writer.write('solidcraft-mcp',execute,spent,check,signal())).applied,false);
    const read = await writer.write('solidcraft-mcp',inspect,{},check,signal());
    if(race==='command') {
      assert.equal(read.isError,false);
      assert.deepEqual(f.calls,[inspect]);
    } else {
      assert.equal(read.applied,false,race);
      assert.deepEqual(f.calls,[],race);
    }
  }
});
