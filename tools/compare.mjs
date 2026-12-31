// Run with an unpacked ci-info@4.5.0 directory. No network or npm install required.
import {createHash} from 'node:crypto'
import {cpSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
const table=readFileSync(new URL('vendors.json',import.meta.url))
const source=readFileSync(join(process.argv[2],'index.js'))
const hash=x=>createHash('sha256').update(x).digest('hex')
assert.equal(hash(source),'dcdd2ddd393547354501d8f6dc6ab593b037d6ea6ebd1bc54c5b72b5cd97e7b2')
assert.equal(hash(table),'5838f6a790c819423c9556e9eb323b3438a7b3b74995a25dae618372db4c4ae8')
const vendors=JSON.parse(table)
const run=new Function('exports','require','process',source.toString())
function examples(rule){
  if(typeof rule==='string')return [{[rule]:'1'}]
  if(Array.isArray(rule))return [Object.assign({},...rule.map(r=>examples(r)[0]))]
  if(rule.env){
    const vals=rule.any??(rule.includes?['prefix'+rule.includes+'suffix']:['42','false',''])
    return vals.map(s=>({[rule.env]:s}))
  }
  return rule.any?rule.any.flatMap(examples):[rule]
}
const cases=[{}, {CI:'true'}, {CI:'false'}, {CI:'0'}, {CI:''}, {GITHUB_ACTIONS:'1',VERCEL:'1'}]
for(const k of 'BUILD_ID BUILD_NUMBER CI_APP_ID CI_BUILD_ID CI_BUILD_NUMBER CI_NAME CONTINUOUS_INTEGRATION RUN_ID'.split(' '))cases.push({[k]:'1'})
for(const v of vendors){
  for(const env of examples(v.env)){
    cases.push(env,{...env,CI:'false'})
    for(const k of Object.keys(env))cases.push({...env,[k]:''})
    if(v.pr)for(const pr of examples(v.pr))cases.push({...env,...pr})
  }
}
let tests='namespace ci_info\n'
tests+=`priv fn same(a: Info, b: Info) {
    assert a.is_ci == b.is_ci
    assert a.id == b.id
    assert a.name == b.name
    assert a.is_pr == b.is_pr
    assert a.providers.len() == b.providers.len()
    for i in 0..a.providers.len() { assert a.providers[i] == b.providers[i] }
}
`
const covered=new Set()
for(const [i,env] of cases.entries()){
  const result={}
  run(result,()=>vendors,{env})
  const ids=vendors.filter(v=>result[v.constant]).map(v=>v.constant)
  ids.forEach(id=>covered.add(id))
  const q=JSON.stringify
  tests+='\ntest "npm '+i+' '+(result.id??'generic')+'" {\n    let env: Map<str, str> = Map.new()\n'
  for(const [k,v] of Object.entries(env))tests+='    env.insert('+q(k)+', '+q(v)+')\n'
  tests+='    let got = detect_from(env)\n    assert got.is_ci == '+result.isCI+'\n'
  for(const k of ['id','name'])tests+='    assert '+(result[k]===null?'got.'+k+'.is_none()':'(got.'+k+' ?? "") == '+q(result[k]))+'\n'
  tests+='    assert '+(result.isPR===null?'got.is_pr.is_none()':'(got.is_pr ?? '+!result.isPR+') == '+result.isPR)+'\n'
  tests+='    assert got.providers.len() == '+ids.length+'\n'
  ids.forEach((id,j)=>tests+='    assert got.providers['+j+'] == '+q(id)+'\n')
  // Repeat every fixture on the large-map lookup path.
  tests+='    for i in 0u64..129u64 { env.insert("UNRELATED_$i", "ignored") }\n    same(got, detect_from(env))\n'
  const fields=Object.entries(env).map(([k,v])=>'('+q(k)+', '+q(v)+')').join(', ')
  tests+='    let fixed = '+(fields?'std.sys.EnvMap.from(['+fields+'])?':'std.sys.EnvMap.empty()')+'\n'
  tests+='    provide { std.sys.Env.Fixed(move fixed) } {\n'
  tests+='        same(got, detect())\n        same(got, detect_bulk())\n    }\n}\n'
}
assert.equal(covered.size,vendors.length)
console.log(cases.length,'npm comparisons covering',covered.size,'providers')
const dir=mkdtempSync(join(tmpdir(),'ci-info-'))
const root=fileURLToPath(new URL('../',import.meta.url))
try{
  const cwd=join(dir,'app')
  for(const path of ['src','package.blood'])cpSync(join(root,path),join(cwd,path),{recursive:true})
  writeFileSync(join(cwd,'src/compare_tests.blood'),tests)
  execFileSync('blood',['test','--release'],{cwd,stdio:'inherit',env:{...process.env,BLOOD_DB:join(dir,'store')}})
}finally{rmSync(dir,{recursive:true,force:true})}
