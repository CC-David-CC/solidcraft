// Transport glue for a single signed-in account frame. Only the host holds grants.
const method = 'solidcraft-mcp';
const prefix = 'solidcraft:account-mcp';
const gateKey = '__webosSolidCommit';
const stale = () => { throw new DOMException('Document changed', 'AbortError'); };
const requireLive = ok => { if (!ok) stale(); };
const object = v => v && typeof v === 'object' && !Array.isArray(v);
const decimal = v => typeof v === 'string' && /^(0|[1-9][0-9]{0,19})$/.test(v);
export const validDesignTitle = name => typeof name === 'string' && name.length > 0 && name === name.trim() &&
  name !== '.' && name !== '..' && new TextEncoder().encode(name).length <= 240 &&
  !/[\\/:\p{Cc}\p{Cs}\u061c\u200e\u200f\u2028-\u202e\u2066-\u2069\ufeff]/u.test(name);
const pathOK = v => typeof v === 'string' && /\.sc$/i.test(v) &&
  new TextEncoder().encode(v).length <= 2048 && !/[\\:\x00-\x1f\x7f-\x9f]/.test(v) &&
  v.split('/').every(p => p && p !== '.' && p !== '..');
const text = (value,isError=false) => ({content:[{type:'text',text:JSON.stringify(value)}],isError});
const changed = revision => ({status:'document-changed',applied:false,revision});
const unconfirmed = () => Object.assign(Error('Check the document before continuing. Do not replay.'),{outcome:'unknown'});
const used = new WeakSet();

async function digest(bytes) {
  requireLive(bytes instanceof ArrayBuffer && bytes.byteLength > 0 && bytes.byteLength <= 128 * 1024 * 1024);
  const hash = await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash),byte => byte.toString(16).padStart(2,'0')).join('');
}

function snapshot(state) {
  const {ownerId,workspaceId,instanceId,sessionId,documentId,resourceId,generation,revision,path,
    sha256,acceptedRevision,humanGeneration} = state();
  requireLive([ownerId,workspaceId,instanceId,sessionId,generation].every(v => typeof v === 'string' && v.length) &&
    decimal(documentId) && decimal(revision) && (path === null || (pathOK(path) &&
    typeof sha256 === 'string' && /^[a-f0-9]{64}$/.test(sha256) && typeof acceptedRevision === 'string' && acceptedRevision)) &&
    resourceId === (path || 'draft:'+documentId));
  return {ownerId,workspaceId,instanceId,sessionId,documentId,resourceId,generation,revision,path,sha256,acceptedRevision,humanGeneration};
}

async function verify(files,target,signal) {
  if (target.path === null) return;
  const current = await files.version(target.path,{signal});
  requireLive(current.sha256 === target.sha256 && current.acceptedRevision === target.acceptedRevision);
}

// Consume the grant synchronously inside AccountView::mcp, including the start of
// storage.save for a captured native ticket. No later message can reuse this gate.
async function issue(frame,target,input,signal,guard,admit,capture) {
  const win = frame.contentWindow, parent = frame.ownerDocument.defaultView;
  const origin = parent.location.origin;
  requireLive(win && origin !== 'null' && !(gateKey in win));
  const {generation,documentId,revision,path} = target;
  const packet = {type:prefix,requestId:crypto.randomUUID(),generation,documentId,revision,path,input,
    ...(capture && {ticket:capture.ticket,destination:capture.path})};
  const expires = performance.now()+10000;
  let consumed = false;
  function gate(data) {
    if (consumed || performance.now() >= expires || !data ||
        !Object.keys(packet).every(k => packet[k] === data[k])) return false;
    consumed = true;
    guard();
    admit();
    return true;
  }
  Object.defineProperty(win,gateKey,{value:gate,configurable:true});
  let timer,receive,abort;
  try {
    return await new Promise((resolve,reject) => {
      abort = () => reject(unconfirmed());
      receive = event => {
        const r = event.data;
        if (event.source !== win || event.origin !== origin || r?.type !== prefix+'-result' ||
            r.generation !== generation || r.requestId !== packet.requestId) return;
        if (r.status === 'document-changed' && !consumed) return resolve(r);
        if (!consumed || r.projectState?.documentId !== documentId || !decimal(r.projectState.revision)) return abort();
        resolve(r);
      };
      parent.addEventListener('message',receive);
      signal.addEventListener('abort',abort,{once:true});
      timer = setTimeout(abort,12000);
      guard();
      win.postMessage(packet,origin);
    });
  } finally {
    clearTimeout(timer);
    parent.removeEventListener('message',receive);
    signal.removeEventListener('abort',abort);
    if (win[gateKey] === gate) delete win[gateKey];
  }
}

export function createSolidCraftEditor({frame,state,authorize,files,native,save,refresh}) {
  let busy = false, writer;
  async function openWriter(signal,valid,firstCheck) {
    requireLive(!busy && (!writer || writer.aborted) && !signal.aborted && valid());
    const win = frame.contentWindow, doc = frame.contentDocument;
    let target = snapshot(state), retired = false;
    function assertWriter() {
      native.assertLive();
      requireLive(!retired && !signal.aborted && valid() && !frame.inert && frame.contentWindow === win &&
        doc && frame.contentDocument === doc);
    }
    function live(check) {
      check();
      assertWriter();
    }
    function guard(check) {
      live(check);
      requireLive(JSON.stringify(target) === JSON.stringify(snapshot(state)));
    }
    function newer(previous,seen) {
      const {revision,humanGeneration} = seen;
      return BigInt(revision) >= BigInt(previous.revision) &&
        Number.isSafeInteger(humanGeneration) && humanGeneration >= previous.humanGeneration &&
        (revision !== previous.revision || humanGeneration !== previous.humanGeneration) &&
        JSON.stringify({...previous,revision,humanGeneration}) === JSON.stringify(seen);
    }
    busy = true;
    try {
      guard(firstCheck);
      await verify(files,target,signal);
      guard(firstCheck);
      writer = signal;
    } finally { busy = false; }

    async function write(id,input,candidate,check,commandSignal) {
      if (!object(candidate) || used.has(candidate)) return changed(target.revision);
      used.add(candidate);
      if (busy || id !== method || retired || writer !== signal) return changed(target.revision);
      busy = true;
      let admitted = false, capture, writing, expected;
      let basis = target;
      const current = () => {
        requireLive(!commandSignal?.aborted);
        live(check);
        requireLive(JSON.stringify(basis) === JSON.stringify(snapshot(state)));
      };
      // At a successful pre-dispatch boundary a human may have edited this
      // exact part. Spend the grant, retain the old target and require a new
      // inspection. A failed check or a different binding still retires it.
      const afterWait = () => {
        // Stopping one command cannot authorize a write or end a live
        // editor session. Check the session even when the command is gone.
        const stopped = commandSignal?.aborted === true;
        if (!stopped) check();
        assertWriter();
        const seen = snapshot(state);
        if (newer(basis,seen)) return changed(seen.revision);
        requireLive(JSON.stringify(basis) === JSON.stringify(seen));
        if (stopped) return changed(seen.revision);
      };
      try {
        live(check);
        const seen = snapshot(state);
        // A fresh inspection may observe a newer revision of the very same
        // part. No pending edit follows the user, and only a successful read
        // advances the writer. Keep the file pin, owner and instance fixed.
        if (newer(target,seen)) basis = seen;
        current();
        const encoded = JSON.stringify(input);
        requireLive(typeof encoded === 'string' && new TextEncoder().encode(encoded).length <= 32768);
        const action = JSON.parse(encoded);
        const {instanceId,sessionId,documentId,resourceId,revision} = basis;
        requireLive(await authorize(candidate,{instanceId,sessionId,documentId,resourceId,operation:id}) === true);
        let stalePart = afterWait();
        if (stalePart) return stalePart;
        requireLive(object(action) && Object.keys(action).length === 2 && object(action.arguments) &&
          typeof action.name === 'string' && JSON.stringify(input) === encoded);
        // A definitive refusal must consume its one-use grant too. No write,
        // save ticket or model retry may follow a changed human revision.
        if (basis !== target && action.name !== 'inspect_design') return changed(basis.revision);
        const saving = action.name === 'save', args = action.arguments;
        const path = Object.hasOwn(args,'path') ? args.path : target.path;
        if (saving && (!pathOK(path) || Object.keys(args).some(k => k !== 'path')))
          return text('Choose a relative .sc account file.',true);
        await refresh();
        stalePart = afterWait();
        if (stalePart) return stalePart;
        await verify(files,target,signal);
        stalePart = afterWait();
        if (stalePart) return stalePart;
        if (saving) {
          capture = await native.captureSessionSave({documentId,revision,path});
          stalePart = afterWait();
          if (stalePart) return stalePart;
          requireLive(capture && capture.generation === target.generation && capture.documentId === documentId &&
            capture.revision === revision && capture.path === path && decimal(capture.ticket));
          expected = await digest(capture.bytes);
          stalePart = afterWait();
          if (stalePart) return stalePart;
        }
        const reply = await issue(frame,basis,encoded,signal,current,() => {
          admitted = true;
          if (saving) {
            writing = Promise.resolve(save(capture));
            writing.catch(() => {}); // observed below, even if the frame reply is delayed
          }
        },capture);
        if (!admitted) {
          retired = !newer(target,snapshot(state));
          return changed(reply.projectState?.revision);
        }
        if (saving) {
          const outcome = await writing;
          if (outcome?.error || outcome?.binding?.path !== path || !outcome.binding.acceptedRevision ||
              outcome.binding.sha256 !== expected) throw unconfirmed();
          // Save As may retire the old link. Only the exact adopted binding can
          // complete this grant. An independent human Save As remains stale.
          native.assertLive();
          const binding = outcome.binding;
          const adopted = {...target,path,resourceId:path,sha256:binding.sha256,acceptedRevision:binding.acceptedRevision};
          const exact = () => requireLive(!signal.aborted && frame.contentWindow === win && frame.contentDocument === doc &&
            JSON.stringify(snapshot(state)) === JSON.stringify(adopted));
          exact();
          await verify(files,binding,signal);
          exact();
          retired = true;
          return {...text({path}),status:'saved',savedPath:path,revision};
        }
        live(check);
        const after = snapshot(state);
        requireLive(JSON.stringify({...basis,revision:after.revision}) === JSON.stringify(after) &&
          after.revision === reply.projectState.revision && BigInt(after.revision) >= BigInt(revision));
        if (basis !== target) {
          requireLive(after.revision === basis.revision);
          if (reply.status !== 'ok' || reply.result?.isError === true ||
              !Array.isArray(reply.result?.content) || !reply.result.content.length)
            return changed(after.revision);
        }
        target = after;
        if (reply.status === 'refused') return {...text('Unsupported command or parameters.',true),revision:after.revision};
        requireLive(reply.status === 'ok' && Array.isArray(reply.result?.content));
        return {content:reply.result.content,isError:reply.result.isError === true,revision:target.revision};
      } catch {
        if (admitted && capture) {
          // Refresh a still-bound file after a conflict. Even matching bytes
          // cannot replace an acknowledgement of native adoption.
          try {
            current();
            await files.version(capture.path,{signal});
          } catch { /* A revoked scope cannot be used for verification. */ }
        }
        retired = true;
        if (admitted) throw unconfirmed();
        let revision;
        try { revision = state()?.revision; } catch { /* closed window */ }
        return changed(revision);
      } finally {
        try {
          if (capture && !admitted) await native.acknowledge(capture,{outcome:'failed'});
        } finally { busy = false; }
      }
    }
    return Object.freeze({write});
  }
  return Object.freeze({openWriter});
}

// The existing shared transport validates the generated schemas. Links never
// enter model arguments. A replacement window needs its own verified link.
export function solidcraftServer(craftServer,tools,api) {
  return craftServer(tools,async (name,args,link,signal) => {
    const before = api.linked();
    const refuse = () => ({link:null,result:text('Check the linked SolidCraft design before continuing.',true)});
    if (name === 'open' || name === 'new_design') {
      const path = name === 'open' ? args.path : null;
      const keys = Object.keys(args);
      const title = name === 'new_design' && keys.length ? args.name : undefined;
      const separate = name === 'new_design' && before?.app === 'solidcraft' &&
        before.link && link === before.link && typeof api.newTab === 'function';
      if ((!separate && (before || link)) || (name === 'open' ? !pathOK(path) || keys.length !== 1 :
          keys.length && (keys.length !== 1 || keys[0] !== 'name' || !validDesignTitle(title))))
        return refuse();
      signal.throwIfAborted();
      const opened = separate ? await api.newTab(link,signal,title) : await api.open(path,signal,title);
      signal.throwIfAborted();
      const current = api.linked();
      if (!opened?.link || current?.app !== 'solidcraft' || current.link !== opened.link ||
          !opened.window || current.window !== opened.window || current.path !== path) return refuse();
      if (separate && (current.link === before.link || current.window === before.window)) return refuse();
      if (title !== undefined && opened.designName !== title) return refuse();
      return {link:current.link,result:text(title === undefined ? {path} : {path,name:title})};
    }
    if (!link || before?.app !== 'solidcraft' || before.link !== link) return refuse();
    const reply = await api.call(link,name,args,signal);
    signal.throwIfAborted();
    if (reply?.applied === false) return refuse();
    if (!Array.isArray(reply?.content)) throw unconfirmed();
    return {result:{content:reply.content,isError:reply.isError === true},
      ...(reply.status === 'saved' || api.linked()?.link !== link ? {link:null} : {})};
  });
}

// Inject the assembly's bindCraftChat and window identity instead of importing
// the Desktop or deriving a target from the focused window.
export function connectSolidCraft({host,context,storage,native,frame,element,accountSession,signal,valid,
  save,identity,bindCraftChat}) {
  const invocations = new WeakMap(), listeners = new Set(), input = new EventTarget();
  const events = new AbortController();
  let humanGeneration = 0;
  function takeover(event) {
    if (!event.isTrusted) return;
    humanGeneration++;
    input.dispatchEvent(new Event('change'));
  }
  function state() {
    native.assertLive();
    const {binding,identity:document,pending} = storage.inspect();
    const project = accountSession.currentProject();
    const scope = identity();
    requireLive(!signal.aborted && valid() && context.valid() && !context.files.temporary &&
      context.owner === host.w.ownerSub && scope.ownerId === context.owner && scope.instanceId &&
      project?.available && project.capturable && !project.unfinishedEdit && !pending &&
      document?.generation === project.generation && document.documentId === project.documentId);
    const path = binding?.path ?? null;
    if (path) {
      const launch = host.w.launchContext;
      requireLive(launch?.storage === 'account' && launch.owner === context.owner && launch.path === path &&
        launch.sha256 === binding.sha256 && launch.acceptedRevision === binding.acceptedRevision);
    }
    return {...scope,...document,path,humanGeneration,revision:project.revision,
      sha256:binding?.sha256,acceptedRevision:binding?.acceptedRevision,resourceId:path || 'draft:'+document.documentId};
  }
  function capture() {
    const current = snapshot(state);
    requireLive(!accountSession.currentProject().operationPending);
    return {...current,stamp:JSON.stringify(current)};
  }
  function authorize(candidate,expected) {
    const grant = invocations.get(candidate);
    invocations.delete(candidate);
    if (!grant || grant.request.command !== expected.operation || grant.request.documentId !== expected.documentId ||
        grant.request.resourceId !== expected.resourceId) return false;
    grant.check();
    return true;
  }
  const adapter = createSolidCraftEditor({frame,state,authorize,files:context.files,native,save,
    refresh:async () => { accountSession.observe(); }});
  const editor = {...adapter,capture,generation:() => humanGeneration,
    // Account editing is private to the terminal writer. Legacy Desktop
    // actions have separate authorization and cannot select this dispatcher.
    commands:[],review:stale,execute:stale};
  const fileBinding = {
    snapshot() {
      const {identity,binding} = storage.inspect();
      return {loaded:!!identity,documentId:identity?.documentId,path:binding?.path ?? null,
        revision:binding?.sha256 ?? null,acceptedRevision:binding?.acceptedRevision};
    },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); }
  };
  const disconnect = bindCraftChat({editor,host,context,valid,invocations,input,view:{fileBinding,lifecycle:accountSession}});
  for (const target of [frame.contentWindow,element])
    for (const type of ['pointerdown','keydown','beforeinput','compositionstart','paste','cut','drop','wheel'])
      target.addEventListener(type,takeover,{capture:true,passive:true,signal:events.signal});
  const dispose = () => { events.abort(); disconnect(); };
  signal.addEventListener('abort',dispose,{once:true});
  return {dispose,bindingChanged() { for (const fn of listeners) fn(); }};
}
