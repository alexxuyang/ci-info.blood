# Blood 0.0.25–0.0.28 performance probes

Run the standalone probes from this directory with Python 3.9+ and the official Blood binaries in version order.

```sh
python3 run.py /path/to/0.0.25/blood /path/to/0.0.26/blood /path/to/0.0.27/blood /path/to/0.0.28/blood
```

Append `--libs /path/to/ci-info.blood /path/to/to-regex-range.blood` to include application controls. The branch workflow uses ci-info at a2fb446 and to-regex-range at e0d585a. The standalone package in `minimal/` has no third-party dependencies.

- Clone runtime-owned 2, 58 and 94 byte strings. The two longer strings are the actual generated regex fragments. Read length without copying as a control.
- Probe a 260-entry map using dynamic keys and an unrolled group of eight literal keys. The literal group reports time per lookup. The library control reports time per complete detection.
- Warm the actual cache with one range before timing hits. The returned strings remain independently owned.

Each version gets a separate build store. On one host, rotate process order and repeat in reverse. Each process discards three warm-up batches and checks nine measured batches per case. Report the median of the process medians in ns/op. Raw measurements and checksums are in `results/samples.csv`. Positive changes mean slower. Do not compare absolute timings across different hosts.
