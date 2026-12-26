// SchemaRelay Local — pure, bounded JSON-schema profile diagnostics.
export const PROFILES = Object.freeze([
  {id:'openai', name:'OpenAI', detail:'Strict general models (Responses / Chat Completions)', doc:'https://developers.openai.com/api/docs/guides/structured-outputs'},
  {id:'openai-ft', name:'OpenAI fine-tuned', detail:'Additional documented restrictions', doc:'https://developers.openai.com/api/docs/guides/structured-outputs'},
  {id:'claude', name:'Claude', detail:'Current raw JSON output schema (5.6+ rules; prior models differ)', doc:'https://platform.claude.com/docs/en/build-with-claude/structured-outputs/schema-rules'},
  {id:'gemini', name:'Gemini', detail:'Interactions API JSON structured output', doc:'https://ai.google.dev/gemini-api/docs/structured-output'}
]);
export const RULE_DATE='2026-12-26';
export const LIMITS=Object.freeze({bytes:262144,nodes:3000,depth:64,findings:2500});
const own=(o,k)=>Object.hasOwn(o,k);
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const esc=s=>String(s).replaceAll('~','~0').replaceAll('/','~1');
const child=(p,k)=>p+'/'+esc(k);
const types=new Set(['object','array','string','number','integer','boolean','null']);
const mapKeys=['properties','$defs','definitions','patternProperties','dependentSchemas'];
const arrayKeys=['anyOf','oneOf','allOf','prefixItems'];
const schemaKeys=['items','additionalProperties','additionalItems','contains','not','if','then','else','propertyNames','unevaluatedProperties','unevaluatedItems'];
const unsupportedOpenAI=new Set(['allOf','not','dependentRequired','dependentSchemas','if','then','else']);
const unsupportedFT=new Set(['minLength','maxLength','pattern','format','minimum','maximum','multipleOf','patternProperties','minItems','maxItems']);
const unsupportedClaude=new Set(['oneOf','not','minimum','maximum','exclusiveMinimum','exclusiveMaximum','multipleOf','maxItems','uniqueItems','contains','minContains','maxContains','prefixItems']);
const ignoredGemini=new Set(['allOf','minLength','maxLength','minProperties','maxProperties','uniqueItems','contains','minContains','maxContains','min_length','max_length','min_properties','max_properties','unique_items','min_contains','max_contains']);
const openaiKnown=new Set(['$schema','$id','$ref','$defs','definitions','title','description','type','properties','required','additionalProperties','enum','const','items','anyOf','minLength','maxLength','pattern','format','minimum','maximum','exclusiveMinimum','exclusiveMaximum','multipleOf','minItems','maxItems',...unsupportedOpenAI]);
const claudeKnown=new Set(['$schema','$id','$ref','$defs','definitions','title','description','type','properties','required','additionalProperties','enum','const','items','anyOf','allOf','default','format','pattern','minItems','minLength','maxLength',...unsupportedClaude]);
const geminiKnown=new Set(['$schema','$id','$ref','$defs','definitions','$anchor','title','description','type','properties','required','additionalProperties','enum','format','minimum','maximum','items','prefixItems','minItems','maxItems','anyOf','oneOf',...ignoredGemini]);
const knownSets={openai:openaiKnown,'openai-ft':openaiKnown,claude:claudeKnown,gemini:geminiKnown};
const commonFormatOpenAI=new Set(['date-time','time','date','duration','email','hostname','ipv4','ipv6','uuid']);
const commonFormatClaude=new Set([...commonFormatOpenAI,'uri']);
const openai=['openai','openai-ft'];

export function parseSchema(input){
  if(typeof input!=='string') throw Error('Schema must be JSON text.');
  if(new TextEncoder().encode(input).length>LIMITS.bytes) throw Error('Input exceeds 256 KiB.');
  let value;
  try {value=JSON.parse(input);} catch {throw Error('Invalid JSON. Provide a complete JSON schema.');}
  if(!record(value)&&typeof value!=='boolean') throw Error('A schema must be a JSON object or a boolean.');
  return value;
}

function resolvePointer(root, ref){
  if(ref==='#')return '#';
  if(!ref.startsWith('#/')) return null;
  let pieces;
  try{pieces=decodeURIComponent(ref.slice(2)).split('/').map(s=>{
    if(/~(?![01])/.test(s))throw Error();
    return s.replaceAll('~1','/').replaceAll('~0','~');
  });}catch{return null;}
  let node=root,p='#';
  for(const key of pieces){
    if(node===null||typeof node!=='object'||!own(node,key))return null;
    node=node[key]; p=child(p,key);
  }
  return p;
}

export function inspect(input){
  const root=parseSchema(input);
  const bytes=new TextEncoder().encode(input).length;
  const findings=[];
  let truncated=false,nodes=0,maxDepth=0,properties=0,enumValues=0,stringUnits=0;
  const records=new Map(),edges=new Map(),refs=[],definitionPropertyCounts=new Map([['#',0]]);
  const add=(providers,level,code,path,message,action)=>{
    for(const provider of Array.isArray(providers)?providers:[providers]){
      if(findings.length>=LIMITS.findings){truncated=true;return;}
      findings.push({provider,level,code,path,message,action});
    }
  };
  const shared=PROFILES.map(p=>p.id);
  const syntax=(code,p,msg,act)=>add(shared,'blocker',code,p,msg,act);
  const stack=[{s:root,p:'#',d:0,def:'#'}];
  const push=(s,p,d,def,parent=null)=>{if(parent!==null){edges.get(parent).push(p);}stack.push({s,p,d,def});};
  // This is a syntactic walk: schema-bearing keyword locations only, never input data values.
  while(stack.length){
    const {s,p,d,def}=stack.pop();
    if(++nodes>LIMITS.nodes||d>LIMITS.depth)throw Error('Schema exceeds analysis safety limit (3,000 nodes or 64 nested schema edges).');
    maxDepth=Math.max(maxDepth,d); records.set(p,s);edges.set(p,[]);
    if(typeof s==='boolean'){
      if(s===false||p==='#')add(shared,'review','boolean-schema',p,'Boolean schema needs provider-specific verification.','Use an explicit typed schema when possible.');
      continue;
    }
    if(!record(s)){syntax('schema-shape',p,'A schema node must be an object or boolean.','Replace invalid schema node.');continue;}
    const keys=Object.keys(s);
    let validTypes=null;
    if(own(s,'type')){
      const ts=Array.isArray(s.type)?s.type:[s.type];
      if(!ts.length||ts.some(t=>!types.has(t))||new Set(ts).size!==ts.length)syntax('type-shape',child(p,'type'),'Invalid or repeated JSON Schema type.','Use one valid type or a nonempty unique array of valid types.');
      else validTypes=ts;
    }
    if(p==='#'&&(!validTypes||validTypes.length!==1||validTypes[0]!=='object'||own(s,'anyOf')))add(openai,'blocker','openai-root-object',p,'The strict OpenAI root must be an object, not a root union.','Wrap the result schema in an object with a named property.');
    for(const key of keys){
      const kp=child(p,key);
      for(const pr of shared){
        if(!knownSets[pr].has(key)&&!(pr==='openai-ft'&&unsupportedFT.has(key)))add(pr,'review','keyword-not-profiled',kp,'Keyword is not covered by this provider profile.','Check current provider docs and validate actual output in your app.');
      }
      if(unsupportedOpenAI.has(key))add(openai,'blocker','openai-composition',kp,'Strict OpenAI documents this composition keyword as unsupported.','Redesign the structure explicitly; test the original business constraint locally.');
      if(unsupportedFT.has(key))add('openai-ft','blocker','openai-ft-constraint',kp,'This keyword is excluded on the documented fine-tuned model profile.','Keep the original validation rule and enforce it after generation.');
      if(unsupportedClaude.has(key))add('claude','blocker','claude-constraint',kp,'The raw Claude schema profile excludes this constraint.','Preserve it in application validation rather than silently deleting it.');
      if(ignoredGemini.has(key))add('gemini','weakened','gemini-ignored',kp,'Gemini Interactions documents this constraint as ignored in decoding.','Keep the source schema; enforce this condition on every response.');
    }
    // Documented structural restrictions; use conservative inference for property-bearing nodes.
    const objectIntent=(validTypes?.includes('object')??false)||own(s,'properties');
    const props=record(s.properties)?s.properties:null;
    const required=Array.isArray(s.required)&&s.required.every(x=>typeof x==='string')?s.required:null;
    if(own(s,'required')&&(!required||new Set(required).size!==required.length))syntax('required-shape',child(p,'required'),'Required must be a list of unique strings.','Correct the required field list.');
    if(objectIntent){
      if(!own(s,'additionalProperties')||s.additionalProperties!==false)add([...openai,'claude'],'blocker','closed-object',child(p,'additionalProperties'),'This profile requires a closed object.','Explicitly set false if your contract prohibits extra keys; otherwise redesign dynamic keys.');
      const propNames=Object.keys(props??{});
      if(!required||required.length!==propNames.length||new Set(required).size!==required.length||propNames.some(k=>!required.includes(k)))add(openai,'blocker','openai-required-all',child(p,'required'),'Strict OpenAI requires each declared property exactly once in required.','Decide whether optional values should become required nullable fields; that changes your contract.');
      if(props){properties+=propNames.length;definitionPropertyCounts.set(def,(definitionPropertyCounts.get(def)??0)+propNames.length);for(const n of propNames)stringUnits+=[...n].length;}
      if(required&&s.additionalProperties===false&&required.some(k=>!own(props??{},k))&&!own(s,'patternProperties'))add(shared,'review','closed-required-mismatch',child(p,'required'),'A required key is not explicitly declared in this closed object.','Check whether the source schema is satisfiable.');
    }
    if(own(s,'enum')){
      if(!Array.isArray(s.enum)||!s.enum.length)syntax('enum-shape',child(p,'enum'),'Enum must be a nonempty array.','Correct the enum.');
      else{
        enumValues+=s.enum.length;
        let size=0;
        for(const v of s.enum)if(typeof v==='string'){size+=[...v].length;}
        stringUnits+=size;
        if(s.enum.length>250&&size>15000)add(openai,'blocker','openai-enum-text-size',child(p,'enum'),'This large enum exceeds the documented text budget.','Use shorter labels or simplify the contract.');
        if(s.enum.some(v=>v!==null&&typeof v==='object'))add('claude','blocker','claude-complex-enum',child(p,'enum'),'Claude excludes object and array enum entries.','Use primitive discriminants and validate the rest locally.');
      }
    }
    if(own(s,'const')&&typeof s.const==='string')stringUnits+=[...s.const].length;
    if(own(s,'const')&&s.const!==null&&typeof s.const==='object')add('claude','blocker','claude-complex-const',child(p,'const'),'Claude supports primitive const values only.','Break complex constants into typed fields.');
    for(const name of ['minLength','maxLength','minProperties','maxProperties','minItems','maxItems','minContains','maxContains'])if(own(s,name)&&(!Number.isSafeInteger(s[name])||s[name]<0))syntax('count-shape',child(p,name),'Counting constraint must be a nonnegative safe integer.','Correct the counting constraint.');
    for(const name of ['minimum','maximum','exclusiveMinimum','exclusiveMaximum','multipleOf'])if(own(s,name)&&(!Number.isFinite(s[name])||(name==='multipleOf'&&s[name]<=0)))syntax('numeric-shape',child(p,name),'Invalid numeric constraint.','Use a finite numeric value; multipleOf must be positive.');
    if(own(s,'minItems')&&s.minItems!==0&&s.minItems!==1)add('claude','blocker','claude-minitems',child(p,'minItems'),'Claude accepts only 0 or 1 for minItems in its raw schema profile.','Validate the true minimum after generation.');
    for(const name of ['minLength','maxLength'])if(own(s,name))add('claude','weakened','claude-length',child(p,name),'This string-length keyword is accepted but not enforced.','Validate string length in application code.');
    if(own(s,'format')){
      if(typeof s.format!=='string')syntax('format-shape',child(p,'format'),'Format must be a string.','Correct the schema.');
      else{
        if(!commonFormatOpenAI.has(s.format))add(openai,'review','openai-format-not-listed',child(p,'format'),'Format is outside the profile’s documented string formats.','Check provider/model support; validate format locally.');
        if(!commonFormatClaude.has(s.format))add('claude','review','claude-format-not-listed',child(p,'format'),'Format is outside the profile’s documented formats.','Check support; validate format locally.');
      }
    }
    if(own(s,'pattern')){
      if(typeof s.pattern!=='string')syntax('pattern-shape',child(p,'pattern'),'Pattern must be a string.','Correct the schema; this tool does not evaluate regular expressions.');
      else if(/\\[1-9]|\\[bB]|\(\?[=!]|\(\?<[=!]/.test(s.pattern))add('claude','blocker','claude-regex-feature',child(p,'pattern'),'The pattern uses a documented unsupported regex feature.','Use simpler regex, or validate the original pattern locally.');
    }
    if(own(s,'anyOf')&&(own(s,'type')||own(s,'properties')))add('claude','blocker','claude-anyof-sibling',child(p,'anyOf'),'Current Claude rules exclude an anyOf beside type or properties.','Use self-contained branches and keep source validation.');
    if(own(s,'anyOf')&&own(s,'type'))add('gemini','weakened','gemini-union-sibling',child(p,'anyOf'),'Gemini documents that a sibling type disables this union during decoding.','Use stand-alone, self-contained union branches; validate source schema.');
    if(own(s,'oneOf')){
      add('gemini','weakened','gemini-oneof',child(p,'oneOf'),'Gemini treats oneOf as non-exclusive anyOf.','Validate that exactly one branch matches afterward.');
      if(own(s,'type'))add('gemini','weakened','gemini-union-sibling',child(p,'oneOf'),'A sibling type causes Gemini to ignore this union.','Use a stand-alone union and preserve original validation.');
    }
    if(Array.isArray(s.allOf)&&s.allOf.length>0){
      if(s.allOf.some(v=>record(v)&&['$ref','anyOf','allOf'].some(k=>own(v,k))))add('claude','blocker','claude-allof-sibling',child(p,'allOf'),'Claude excludes this composition with reference or nested composition.','Flatten compatible branch constraints manually; validate the original contract.');
      const declared=s.allOf.filter(v=>record(v)&&typeof v.type==='string').map(v=>v.type);
      if(declared.some(a=>declared.some(b=>a!==b&&!(['number','integer'].includes(a)&&['number','integer'].includes(b)))))add('claude','blocker','claude-allof-conflict',child(p,'allOf'),'Declared branch types conflict.','Revisit the source schema; allOf is an intersection.');
    }
    if(own(s,'$ref')){
      const rp=child(p,'$ref');
      if(typeof s.$ref!=='string')syntax('ref-shape',rp,'Reference must be a string.','Correct the reference.');
      else if(!s.$ref.startsWith('#')){
        add('claude','blocker','claude-external-ref',rp,'Claude excludes external references.','Bundle a self-contained schema and check each reference.');
        add([...openai,'gemini'],'review','external-ref',rp,'External reference cannot be inspected offline.','Use a verified local schema or validate against your own resolver.');
      }else if(s.$ref!=='#'&&!s.$ref.startsWith('#/'))add(shared,'review','anchor-ref',rp,'Named anchors are not resolved by this checker.','Verify the target and provider behavior manually.');
      else refs.push({from:p,ref:s.$ref});
    }
    if(own(s,'$id')&&p!=='#')add(shared,'review','nested-id',child(p,'$id'),'Nested identifiers may change reference resolution scope.','This checker assumes root-relative pointers; check resolution with a full schema validator.');
    for(const key of mapKeys)if(own(s,key)){
      if(!record(s[key]))syntax('map-shape',child(p,key),'Expected an object mapping names to schemas.','Correct the schema container.');
      else for(const [name,v] of Object.entries(s[key])){
        const np=child(child(p,key),name),isDef=['$defs','definitions'].includes(key);
        if(isDef){stringUnits+=[...name].length;definitionPropertyCounts.set(np,0);}
        push(v,np,d+1,isDef?np:def,isDef?null:p);
      }
    }
    for(const key of arrayKeys)if(own(s,key)){
      if(!Array.isArray(s[key])||!s[key].length)syntax('array-shape',child(p,key),'Expected a nonempty array of schemas.','Correct the schema container.');
      else s[key].forEach((v,i)=>push(v,child(child(p,key),i),d+1,def,p));
    }
    for(const key of schemaKeys)if(own(s,key)){
      if(key==='items'&&Array.isArray(s[key])){
        add(shared,'review','legacy-tuple-items',child(p,key),'Array-of-schemas items is a legacy tuple notation.','Use the provider’s explicitly supported tuple form or homogeneous items.');
        s[key].forEach((v,i)=>push(v,child(child(p,key),i),d+1,def,p));
      }else if(!(key==='additionalProperties'&&typeof s[key]==='boolean'))push(s[key],child(p,key),d+1,def,p);
    }
  }
  if(typeof root==='boolean')add(openai,'blocker','openai-root-object','#','The strict OpenAI root must be a typed object.','Wrap in an object schema.');
  for(const {from,ref} of refs){
    const target=resolvePointer(root,ref);
    if(!target||!records.has(target))add(shared,'review','unresolved-ref',child(from,'$ref'),'Local pointer is missing or not a recognized schema location.','Verify that the pointer targets an actual schema.');
    else edges.get(from).push(target);
  }
  // DFS over semantic edges + local refs, excluding mere definition storage.
  const colors=new Map(),cycles=new Set();
  for(const p of records.keys()){
    if(colors.has(p))continue;
    const work=[{p,i:0}];colors.set(p,1);
    while(work.length){
      const top=work.at(-1),next=(edges.get(top.p)??[])[top.i++];
      if(next===undefined){colors.set(top.p,2);work.pop();continue;}
      if(colors.get(next)===1)cycles.add(next);
      else if(!colors.has(next)){colors.set(next,1);work.push({p:next,i:0});}
    }
  }
  for(const p of cycles){
    add('claude','blocker','claude-recursive',p,'A local reference cycle was detected; Claude excludes recursive schemas.','Represent nesting with a flat list or a bounded nonrecursive schema.');
    add('gemini','review','gemini-recursion',p,'Gemini recursion has complexity and optionality restrictions.','Bound recursion and check the target model before use.');
  }
  for(const [p,n] of definitionPropertyCounts)if(n>5000)add(openai,'blocker','openai-property-budget',p,'Root or definition exceeds the documented property budget.','Split or simplify this portion of the schema.');
  if(enumValues>1000)add(openai,'blocker','openai-enum-budget','#','Total enum entries exceed the documented limit.','Reduce enumeration size.');
  if(stringUnits>120000)add(openai,'blocker','openai-string-budget','#','Counted names and string literals exceed the documented budget.','Shorten names and enumeration labels.');
  if(maxDepth>10)add(openai,'review','openai-depth','#','The inline schema walk exceeds ten edges.','The API limits nesting; this metric is approximate, not a compiler depth calculation.');
  if(maxDepth>8||properties>200||enumValues>250)add('gemini','review','complexity-review','#','This schema crosses SchemaRelay’s local complexity heuristic.','Test actual provider behavior; this is not a vendor limit.');
  const order={blocker:0,weakened:1,review:2};
  findings.sort((a,b)=>order[a.level]-order[b.level]||a.path.localeCompare(b.path)||a.code.localeCompare(b.code)||shared.indexOf(a.provider)-shared.indexOf(b.provider));
  const summary=Object.fromEntries(shared.map(p=>[p,{blocker:0,weakened:0,review:0}]));
  for(const f of findings)summary[f.provider][f.level]++;
  return {version:'0.1.0',ruleDate:RULE_DATE,metrics:{bytes,nodes,maxDepth,properties,enumValues,localReferenceCycles:cycles.size},summary,findings,truncated};
}

export function selectProvider(report,id='all'){
  if(id==='all')return report;
  if(!PROFILES.some(p=>p.id===id))throw Error('Unknown provider profile.');
  return {...report,summary:{[id]:report.summary[id]},findings:report.findings.filter(f=>f.provider===id)};
}
export function gate(report,mode='strict'){
  if(report.truncated)return false;
  return !report.findings.some(f=>mode==='all'||f.level==='blocker'||f.level==='weakened');
}
