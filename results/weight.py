"""Run on macOS ARM64 with Apple clang. Pass the two --emit ir directories."""
import csv, pathlib, subprocess, sys, tempfile, statistics, re
paths = list(map(pathlib.Path, sys.argv[1:]))
assert len(paths) == 2
weight = ', !prof !{!"branch_weights", i32 1, i32 16}'
with tempfile.TemporaryDirectory() as tmp:
    bins = {}
    for v, folder in zip(['25', '28'], paths):
        sources = sorted(folder.glob('*.ll'))
        src, = [s for s in sources if re.search(r'^define .*probe_probe.copy_text', s.read_text(), re.M)]
        text = src.read_text()
        start = text.index('  br i1 %srdeep_0', text.index('@blood$probe_probe.copy_text$', re.search(r'^define .*probe_probe.copy_text', text, re.M).start()))
        end = text.index('\n', start)
        line = text[start:end]
        assert (weight in line) == (v == '28')
        for mode in ['plain','weighted']:
            mod = pathlib.Path(tmp)/src.name
            mod.write_text(text[:start]+line.replace(weight,'')+(weight if mode=='weighted' else '')+text[end:])
            exe = pathlib.Path(tmp)/(v+mode)
            subprocess.run(['clang','-Wno-override-module','-O3',*[mod if f==src else f for f in sources],'-o',exe],check=True)
            bins[exe.name] = exe
    writer = csv.writer(sys.stdout)
    writer.writerow(['round','variant','case','median_ns'])
    names = list(bins)
    checks = {}
    for i in range(12):
        order = names[i%4:]+names[:i%4]
        for name in (order if i%8<4 else order[::-1]):
            rows = subprocess.check_output([bins[name]],stderr=subprocess.STDOUT,text=True)
            batches = {}
            for row in rows.splitlines():
                k,n,t,c = map(int,row.split())
                assert checks.setdefault(k,(n,c))==(n,c)
                batches.setdefault(k,[]).append(t/n)
            for k,values in batches.items():
                assert len(values)==9
                writer.writerow([i,name,k,statistics.median(values)])
