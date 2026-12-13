"""v3/tools/itch_free.py — itch_free.py <user> <game> <outdir> [name-regex]
Downloads the free uploads of a name-your-own-price (min price $0) itch.io page. Refuses paid pages."""
import json, re, subprocess, sys, os, tempfile
U, G, OUT = sys.argv[1:4]; F = sys.argv[4] if len(sys.argv) > 4 else '.'
os.makedirs(OUT, exist_ok=True); jar = tempfile.mktemp()
def curl(*a):
    return subprocess.run(['curl', '-s', '-L', '-m', '120', '-c', jar, '-b', jar, '-A', 'Mozilla/5.0', *a],
                          capture_output=True, text=True).stdout
base = f'https://{U}.itch.io/{G}'
page = curl(base)
if '"min_price":0' not in page: sys.exit(f'NOT FREE or not found: {G} ({len(page)} bytes)')
lic = re.search(r'Creative Commons Zero|CC0', page); print('licence:', lic.group(0) if lic else 'NOT FOUND')
if not lic: sys.exit('no CC0 on page, stopping')
tok = re.search(r'csrf_token" value="([^"]*)', page).group(1)
dl = json.loads(curl('-X', 'POST', '--data-urlencode', f'csrf_token={tok}', base + '/download_url'))['url']
dp = curl(dl)
for m in re.finditer(r'data-upload_id="(\d+)"', dp):
    blk = dp[m.end():m.end() + 2500]
    name = re.search(r'title="([^"]+)"', blk).group(1); size = re.search(r'file_size"><span>([^<]*)', blk)
    print(m.group(1), name, size.group(1) if size else '?')
    if not re.search(F, name): continue
    r = json.loads(curl('-H', 'X-Requested-With: XMLHttpRequest', '-e', base, '-X', 'POST', '--data-urlencode',
                        f'csrf_token={tok}', f'{base}/file/{m.group(1)}?source=view_game&as_props=1&after_download_lightbox=true'))
    if 'url' not in r: print('  no url', r); continue
    dst = os.path.join(OUT, name)
    subprocess.run(['curl', '-s', '-m', '1800', '-o', dst, r['url']]); print('  ->', dst, os.path.getsize(dst))
