import re, time, json, hashlib, base64, os, shutil
R=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
W=os.path.join(R,'web')
src=open(os.path.join(R,'app','orf_sorter_ui.html'),encoding='utf-8').read()
V=time.strftime('%y%m%d%H%M')
head=open(os.path.join(R,'build','webhead.html'),encoding='utf-8').read().replace('__V__',V)
tail=open(os.path.join(R,'build','webtail.html'),encoding='utf-8').read()
def rep(a,b,n=1):
    global src
    assert src.count(a)==n,(a,src.count(a))
    src=src.replace(a,b)
rep('<title>ORF Sorter</title>','<title>ORF Sorter - Sort genes by start codon</title>\n'+head)
rep('</body>',tail+'</body>')
open(W+'/index.html','w',encoding='utf-8').write(src)

# Ship the Python packages the Pyodide worker needs (same code as desktop).
shutil.copy2(os.path.join(R,'app','orf_sorter.py'), os.path.join(W,'orf_sorter.py'))
shutil.copy2(os.path.join(R,'app','structure_map.json'), os.path.join(W,'structure_map.json'))
# The 3D viewer and the icons are served from the web root too (the page asks for /3Dmol-min.js and /icons/...).
shutil.copy2(os.path.join(R,'app','3Dmol-min.js'), os.path.join(W,'3Dmol-min.js'))
if os.path.isdir(os.path.join(W,'icons')):
    shutil.rmtree(os.path.join(W,'icons'))
shutil.copytree(os.path.join(R,'app','icons'), os.path.join(W,'icons'))
pkg_files=[]
for name in ('core','api','desktop'):
    src_dir=os.path.join(R,name)
    dst_dir=os.path.join(W,name)
    if os.path.isdir(dst_dir):
        shutil.rmtree(dst_dir)
    shutil.copytree(src_dir,dst_dir,ignore=shutil.ignore_patterns('__pycache__','*.pyc','.pytest_cache'))
    for root,_,files in os.walk(dst_dir):
        for f in files:
            if f.endswith('.py'):
                rel=os.path.relpath(os.path.join(root,f),W).replace('\\','/')
                pkg_files.append(rel)
pkg_files.sort()
open(os.path.join(W,'py-packages.json'),'w',encoding='utf-8').write(json.dumps(pkg_files))

# hashes of the inline scripts for the CSP
hs=["'sha256-%s'"%base64.b64encode(hashlib.sha256(m.encode()).digest()).decode() for m in re.findall(r'<script>([\s\S]*?)</script>',src)]
API="https://rest.uniprot.org https://alphafold.ebi.ac.uk https://files.rcsb.org https://api.esmatlas.com"
PY="https://cdn.jsdelivr.net/pyodide/v0.27.7/full/"
page="default-src 'self'; script-src 'self' "+" ".join(hs)+"; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' https://api.ncbi.nlm.nih.gov; worker-src 'self' blob:; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; upgrade-insecure-requests"
worker="default-src 'self'; script-src 'self' "+PY+" 'unsafe-eval' 'wasm-unsafe-eval'; connect-src 'self' "+PY+" "+API+"; object-src 'none'; base-uri 'none'"
common="""  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()
  Cross-Origin-Opener-Policy: same-origin
  X-Frame-Options: DENY
  Strict-Transport-Security: max-age=31536000; includeSubDomains
"""
hd="/*\n"+common+"""/
  Content-Security-Policy: %s
  Cache-Control: no-cache
/index.html
  Content-Security-Policy: %s
  Cache-Control: no-cache
/py-worker.js
  Content-Security-Policy: %s
  Cache-Control: no-cache
/sw.js
  Cache-Control: no-cache
/download
  Content-Security-Policy: default-src 'self'; script-src 'none'; style-src 'unsafe-inline'; img-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
/download.html
  Content-Security-Policy: default-src 'self'; script-src 'none'; style-src 'unsafe-inline'; img-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
/*.py
  Cache-Control: no-cache
/core/*
  Cache-Control: no-cache
/api/*
  Cache-Control: no-cache
/desktop/*
  Cache-Control: no-cache
/py-packages.json
  Cache-Control: no-cache
""" % (page,page,worker)
open(W+'/_headers','w',encoding='utf-8').write(hd)
print(V,len(hs),'py',len(pkg_files))
