// node tools/bench.mjs <unpacked ci-info@4.5.0> > benchmarks/results.json
import {createHash} from 'node:crypto'
import {mkdtempSync,cpSync,writeFileSync,readFileSync,rmSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir,cpus,release} from 'node:os'
import {execFileSync,spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
const bulk=process.argv.includes('--bulk')
const snapshot=process.argv.includes('--snapshot')
const root=fileURLToPath(new URL('../',import.meta.url))
const pkg=resolve(process.argv[2])
const read=path=>readFileSync(path,'utf8')
const hash=path=>createHash('sha256').update(read(path)).digest('hex')
assert.equal(hash(join(pkg,'index.js')),'dcdd2ddd393547354501d8f6dc6ab593b037d6ea6ebd1bc54c5b72b5cd97e7b2')
assert.equal(hash(join(pkg,'vendors.json')),'5838f6a790c819423c9556e9eb323b3438a7b3b74995a25dae618372db4c4ae8')
const child=String.raw`
const start=process.hrtime.bigint()
const pkg=process.argv[1]
let last=require(pkg)
const elapsed=Number(process.hrtime.bigint()-start)
const vendors=require(pkg+'/vendors.json')
function sig(x) {
  return [x.isCI,x.id??'-',x.name??'-',x.isPR??'-',...vendors.filter(v=>x[v.constant]).map(v=>v.constant)].join('|')
}
console.error('first',elapsed,sig(last))
if(!process.env.BENCH_FULL)process.exit(0)
// Re-run npm's original module body without module resolution, compilation or JSON loading.
const source=require('node:fs').readFileSync(pkg+'/index.js','utf8')
const evaluate=new Function('exports','require','process',source)
const load=()=>vendors
const bulk=process.argv.includes('--bulk')
const snapshot={env:{...process.env}}
function detect(p){const out={}; evaluate(out,load,p);return out}
const pool=Array.from({length:16},(_,i)=>detect({env:i%3?{GITHUB_ACTIONS:'1'}:{}}))
let sum
function batch(mode,n){
  sum=0
  const t=process.hrtime.bigint()
  if(mode===0)for(let i=0;i<n;i++)last=detect(process)
  else if(mode===1)for(let i=0;i<n;i++)last=detect(snapshot)
  else for(let i=0;i<n;i++)if(pool[i%16].isCI)sum++
  return Number(process.hrtime.bigint()-t)
}
for(let mode=0;mode<(process.env.BENCH_CACHE?3:2);mode++){
  let n=64
  while(batch(mode,n)<6000000 && n<67108864)n*=2
  for(let j=0;j<7;j++){
    const t=batch(mode,n)
    console.error('sample',mode,n,t,sum,sig(last))
  }
}
`
const github={CI:'true',GITHUB_ACTIONS:'true',GITHUB_EVENT_NAME:'pull_request'}
const scenarios=[
  ['local',{}],['generic',{CI:'true'}],['github-pr',github],
  ['github-push',{...github,GITHUB_EVENT_NAME:'push'}],
  ['gitlab-mr',{CI:'true',GITLAB_CI:'1',CI_MERGE_REQUEST_ID:'7'}],
  ['jenkins',{JENKINS_URL:'example',BUILD_ID:'123',CHANGE_ID:'42'}],
  ['buildkite',{BUILDKITE:'true',BUILDKITE_PULL_REQUEST:'false'}],
  ['codebuild',{CODEBUILD_BUILD_ARN:'example',CODEBUILD_WEBHOOK_EVENT:'PULL_REQUEST_UPDATED'}],
  ['overlap',{...github,VERCEL:'1'}],['disabled',{...github,CI:'false'}],
  ['github-pr-small',github,0],['github-pr-large',github,256]
]
const dir=mkdtempSync(join(tmpdir(),'ci-perf-'))
const cwd=join(dir,'project')
const exe=join(dir,'measure')
const results=[]
function run(which,env,record){
  const proc=which==='blood'?spawnSync(exe,[],{env,encoding:'utf8'}):
    spawnSync(process.execPath,['-e',child,pkg],{env,encoding:'utf8'})
  assert.equal(proc.status,0,proc.stderr)
  const target=record[which]
  for(const line of proc.stderr.trim().split('\n')){
    const [tag,...fields]=line.split(' ')
    if(tag==='first'){
      const [ns,...parts]=fields
      const sig=parts.join(' ')
      record.signature??=sig
      assert.equal(sig,record.signature,record.id)
      target.first.push(+ns)
    }else{
      assert.equal(tag,'sample',line)
      const [mode,n,ns,sum,...parts]=fields
      assert.equal(parts.join(' '),record.signature)
      assert.equal(+sum,mode==='2'?n*10/16:0)
      target[['host','map','cached'][mode]].push([+n,+ns])
    }
  }
}
const median=arr=>{const a=[...arr].sort((x,y)=>x-y); return (a[Math.floor(a.length/2)]+a[Math.floor((a.length-1)/2)])/2}
try {
  cpSync(join(root,'src'),join(cwd,'lib/src'),{recursive:true,filter:p=>!p.endsWith('_tests.blood')})
  cpSync(join(root,'package.blood'),join(cwd,'lib/package.blood'))
  writeFileSync(join(cwd,'workspace.blood'),'Workspace { members: ["speed", "lib"] }')
  cpSync(join(root,'tools/bench.blood.in'),join(cwd,'speed/main.blood'))
  writeFileSync(join(cwd,'speed/package.blood'),'Package { name: "speed", src: ".", deps: [Dep { name: "ci_info", caps: [.Env] }] }')
  const keys=new Set(['BENCH_FULL','BENCH_CACHE',...scenarios.flatMap(([,env])=>Object.keys(env)),...Array.from({length:256},(_,i)=>'PAD_'+i)])
  const setup='for key in '+JSON.stringify([...keys])+' { if std.sys.Env.var(key) is .Some(v) { env.insert(key.clone(), v.clone()) } }'
  writeFileSync(join(cwd,'speed/main.blood'),read(join(root,'tools/bench.blood.in')).replace('// SNAPSHOT',setup).replaceAll('ci_info.detect()',bulk?'ci_info.detect_bulk()':'ci_info.detect()').replace('std.sys.SystemEnv',snapshot?'std.sys.Env.Snapshot':'std.sys.SystemEnv'))
  execFileSync('blood',['build','speed.main','--release','-o',exe],{cwd,env:{...process.env,BLOOD_DB:join(dir,'store')},stdio:['ignore','ignore','inherit']})
  for(const [id,markers,padding=64] of scenarios){
    const empty=()=>({first:[],host:[],map:[],cached:[]})
    const r={id,markers,padding,blood:empty(),npm:empty()}
    const env={...Object.fromEntries(Array.from({length:padding},(_,i)=>['PAD_'+i,'data'])),...markers}
    for(let j=0;j<11;j++){
      for(const which of j%2?['npm','blood']:['blood','npm'])run(which,env,r)
    }
    const full={...env,BENCH_FULL:'1',...(id==='github-pr'?{BENCH_CACHE:'1'}:{})}
    for(const which of ['blood','npm','npm','blood'])run(which,full,r)
    r.mediansNs={}
    for(const key of ['first','host','map',...(id==='github-pr'?['cached']:[])]){
      const pair=['blood','npm'].map(which=>{
        const vals=r[which][key]
        assert.equal(vals.length,key==='first'?13:14)
        return median(key==='first'?vals:vals.map(([n,t])=>t/n))
      })
      r.mediansNs[key]={blood:pair[0],npm:pair[1],ratio:pair[1]/pair[0]}
    }
    results.push(r)
  }
  console.log(JSON.stringify({bulk,snapshot,cpu:cpus()[0].model,kernel:release(),arch:process.arch,node:process.version,npm:'4.5.0',blood:execFileSync('blood',['--version'],{encoding:'utf8'}).trim(),results},null,2))
} finally {rmSync(dir,{recursive:true,force:true})}
