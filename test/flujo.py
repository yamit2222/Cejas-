# Prueba de punta a punta: python3 test/flujo.py <foto> <carpeta de capturas>
import sys
from playwright.sync_api import sync_playwright
foto, out = sys.argv[1:3]
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox'])
    c = b.new_context(viewport={'width':412,'height':892}, device_scale_factor=2, has_touch=True, is_mobile=True, accept_downloads=True)
    g = c.new_page(); errs=[]; reqs=[]
    g.on('pageerror', lambda e: errs.append(str(e))); g.on('console', lambda m: errs.append(m.text) if m.type=='error' else None)
    g.on('request', lambda r: reqs.append(r.url) if not r.url.startswith(('http://localhost','blob:','data:')) else None)
    g.goto('http://localhost:8123/www/index.html'); g.wait_for_timeout(1900); g.screenshot(path=f'{out}/1.png')
    g.set_input_files('#gal', foto); g.wait_for_selector('#lines line', state='attached', timeout=40000); g.wait_for_timeout(1250); g.screenshot(path=f'{out}/2.png')
    g.wait_for_selector('#panel:not([hidden])'); g.wait_for_timeout(900); g.screenshot(path=f'{out}/3.png')
    g.click('[data-tab=ajustes]'); g.wait_for_timeout(200); g.fill('#thick','1.2'); g.click('#zoom'); g.wait_for_timeout(300); g.screenshot(path=f'{out}/4.png')
    g.click('[data-tab=color]'); g.click('[data-k=castano]'); g.click('#zoom'); g.wait_for_timeout(300); g.screenshot(path=f'{out}/5.png')
    with g.expect_download() as d: g.click('#save')
    d.value.save_as(f'{out}/guardada.jpg')
    g.click('[data-tab=forma]'); g.click('[data-k=recta]'); g.click('#back'); assert g.is_visible('#leave'); g.click('#discard'); assert g.is_visible('#home')
    g.set_input_files('#gal', 'src/app.css'); g.wait_for_timeout(500); assert 'abrir' in g.inner_text('#msg'); 
    print('errores:', errs, '\nred externa:', reqs)
