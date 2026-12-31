"""Python 3.9+. Pass Blood binaries in ascending version order."""
import argparse, csv, os, platform, re, shutil, statistics, subprocess, tempfile
from pathlib import Path
root = Path(__file__).resolve().parent
names = ['clone-2','clone-58','clone-94','read-94','map-hit','map-miss','map-mixed','map-borrow','negative-repeat','ports-repeat','github-pr-large','map-literals']
expected = [2,58,94,94,1,0,.25,1,58,94,1,.125]
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument('tools',nargs='+',type=Path)
parser.add_argument('--libs',nargs=2,type=Path,metavar=('CI_INFO','REGEX_RANGE'))
parser.add_argument('--out',type=Path,default=Path('results'))
args = parser.parse_args()
out=args.out.resolve()
out.mkdir(exist_ok=True,parents=True)
print(platform.platform(),platform.machine(),os.environ.get('BLOOD_CPU','default'))
bins={}
with tempfile.TemporaryDirectory() as tmp:
    base=Path(tmp)
    for package,entry in [('minimal','probe'),('controls','control')]:
        if package=='controls' and not args.libs: continue
        cwd=base/package
        shutil.copytree(root/package,cwd/'app')
        if package=='controls':
            for lib,folder in zip(args.libs,['ci','range']):
                shutil.copytree(lib/'src',cwd/folder/'src')
                shutil.copyfile(lib/'package.blood',cwd/folder/'package.blood')
            (cwd/'workspace.blood').write_text('Workspace { members: ["app","ci","range"] }\n')
        else: cwd=cwd/'app'
        for tool in args.tools:
            tool=tool.resolve()
            version=subprocess.check_output([tool,'--version'],text=True).strip()
            print(version,flush=True)
            v=re.search(r'0\.0\.\d+',version).group()
            binary=out/(entry+'-'+v)
            env=dict(os.environ,BLOOD_DB=str(base/(entry+v)),XDG_CACHE_HOME=str(base/('cache'+v)))
            subprocess.run([tool,'build',entry+'.main','--release','-o',binary],cwd=cwd,env=env,check=True)
            bins.setdefault(v,[]).append(binary)
versions=list(bins)
assert len(versions)==len(args.tools)
rows=[]
# Each version gets each position in the run order and its reverse.
for r in range(2*len(versions)):
    k=r%len(versions)
    order=versions[k:]+versions[:k]
    if r>=len(versions): order.reverse()
    for v in order:
        for binary in bins[v]:
            run=subprocess.run([binary],capture_output=True,text=True,check=True)
            for line in run.stderr.splitlines():
                i,n,t,s=map(int,line.split())
                assert t>0 and s==n*expected[i],line
                rows.append([r,v,names[i],n,t,s,t/n])
with (out/'samples.csv').open('w',newline='') as f:
    writer=csv.writer(f)
    writer.writerow(['round','version','case','n','ns','checksum','ns_per_op'])
    writer.writerows(rows)
def median(case,v):
    values=[]
    for r in range(2*len(versions)):
        samples=[row[-1] for row in rows if row[:3]==[r,v,case]]
        assert len(samples)==9
        values.append(statistics.median(samples))
    return statistics.median(values)
report=['| ns/op | '+' | '.join(versions)+' | last vs first |','|---|'+'---:|'*(len(versions)+1)]
for i,name in enumerate(names):
    if not args.libs and i in [8,9,10]: continue
    times=[median(name,v) for v in versions]
    report.append('| '+name+' | '+' | '.join(f'{t:.3f}' for t in times)+f' | {(times[-1]/times[0]-1)*100:+.1f}% |')
print(*report,sep='\n')
(out/'summary.md').write_text('\n'.join(report)+'\n')
