# Recompute the CSP hash for the inline import map after editing index.html
import re, hashlib, base64, sys
p = sys.argv[1] if len(sys.argv) > 1 else 'src/renderer/index.html'
s = open(p).read()
m = re.search(r'<script type="importmap">(.*?)</script>', s, re.S)
h = base64.b64encode(hashlib.sha256(m.group(1).encode()).digest()).decode()
s = re.sub(r"'sha256-[^']+'", f"'sha256-{h}'", s)
open(p, 'w').write(s); print('sha256-' + h)
