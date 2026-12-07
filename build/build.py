import re, time, json, hashlib, base64, os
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
""" % (page,page,worker)
open(W+'/_headers','w',encoding='utf-8').write(hd)
print(V,len(hs))
