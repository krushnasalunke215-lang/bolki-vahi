"""Screenshots of the key screens in a phone-sized hidden Edge window.
Usage: python tools/shots.py <base_url> <out_dir> [lang]"""
import asyncio, base64, json, os, random, shutil, subprocess, sys, time, urllib.request
import websockets

EDGE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
BASE = sys.argv[1].rstrip('/') if len(sys.argv) > 1 else 'http://localhost:8091'
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.environ.get('TEMP', '.'), 'bv_shots')
LANG = sys.argv[3] if len(sys.argv) > 3 else 'mr'
os.makedirs(OUT, exist_ok=True)
port = 9400 + random.randint(0, 400)
prof = os.path.join(os.environ.get('TEMP', '.'), f'edge_bvs_{random.randint(0, 99999)}')

# Walk the meeting to a given point. Returns once the wanted question is waiting.
WALK = r"""
(async (LANG, upto) => {
  const tick = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); });
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const b = window.bolki;
  if (b.flow()) b.flow().stop();
  location.hash = '#/'; await sleep(150);
  b.setLang(LANG === 'mr' ? 'hi' : 'mr'); await sleep(150); b.setLang(LANG); await sleep(300);
  const s = b.sample();
  const W = LANG === 'mr' ? { sav: 'दोनशे' } : LANG === 'hi' ? { sav: 'दो सौ' } : { sav: '200' };
  document.querySelector('[data-act=start]').click();
  let n = 0, saved = 0;
  const t0 = performance.now();
  while (performance.now() - t0 < 20000) {
    await tick();
    const f = b.flow(); if (!f || !f.pending || !f.current) continue;
    const v = f.current;
    if (upto === 'amount' && v.kind === 'amount' && v.stage === 'sav' && saved === 4) return 'ok';
    if (upto === 'confirm' && v.kind === 'yesno' && v.stage === 'sav' && saved === 4) return 'ok';
    if (upto === 'end' && location.hash.startsWith('#/summary')) return 'ok';
    let say = '';
    if (v.kind === 'presence') say = (n++ === 9) ? (document.querySelector('[data-act=absent] .mr') || {}).innerText : s.present;
    else if (v.kind === 'amount' && v.stage === 'sav') say = W.sav;
    else if (v.kind === 'amount' && v.stage === 'rep') say = '550';
    else if (v.kind === 'amount' && v.stage === 'cash') { const m = (v.question || '').match(/₹([\d,]+)/); say = m ? m[1].replace(/,/g, '') : s.next; }
    else if (v.kind === 'amount') say = s.next;
    else if (v.kind === 'yesno') { say = s.yes; if (v.stage === 'sav') saved++; }
    else if (v.kind === 'name') say = s.next;
    else if (v.kind === 'balance') say = s.end;
    b.hear(say);
  }
  return 'timeout';
})
"""

async def main():
    proc = subprocess.Popen([EDGE, '--headless=new', '--disable-gpu', f'--remote-debugging-port={port}', f'--user-data-dir={prof}', '--window-size=412,915', 'about:blank'])
    errs = []
    try:
        for _ in range(60):
            try:
                tabs = json.loads(urllib.request.urlopen(f'http://127.0.0.1:{port}/json').read()); break
            except Exception:
                time.sleep(0.5)
        page = [t for t in tabs if t.get('type') == 'page'][0]
        async with websockets.connect(page['webSocketDebuggerUrl'], max_size=60_000_000) as ws:
            mid = 0
            async def call(method, params=None):
                nonlocal mid
                mid += 1; my = mid
                await ws.send(json.dumps({'id': my, 'method': method, 'params': params or {}}))
                while True:
                    msg = json.loads(await ws.recv())
                    if msg.get('id') == my:
                        return msg
                    if msg.get('method') == 'Runtime.exceptionThrown':
                        errs.append(json.dumps(msg['params'].get('exceptionDetails', {}), ensure_ascii=False)[:400])
            async def ev(js, wait=True):
                r = await asyncio.wait_for(call('Runtime.evaluate', {'expression': js, 'awaitPromise': wait, 'returnByValue': True}), 45)
                return r['result'].get('result', {}).get('value')
            async def shot(name, full=False):
                p = {'format': 'jpeg', 'quality': 75}
                if full:
                    h = await ev('document.documentElement.scrollHeight', False)
                    await call('Emulation.setDeviceMetricsOverride', {'width': 412, 'height': int(h), 'deviceScaleFactor': 1, 'mobile': True})
                r = await call('Page.captureScreenshot', p)
                if full:
                    await call('Emulation.setDeviceMetricsOverride', {'width': 412, 'height': 915, 'deviceScaleFactor': 1, 'mobile': True})
                with open(os.path.join(OUT, name + '.jpg'), 'wb') as f:
                    f.write(base64.b64decode(r['result']['data']))
            await call('Runtime.enable'); await call('Page.enable')
            await call('Emulation.setDeviceMetricsOverride', {'width': 412, 'height': 915, 'deviceScaleFactor': 1, 'mobile': True})
            await call('Page.navigate', {'url': BASE + '/?fast=1'})
            await asyncio.sleep(3.5)
            # 1 home
            await ev(f"window.bolki.setLang('{'hi' if LANG == 'mr' else 'mr'}'); window.bolki.setLang('{LANG}'); location.hash='#/'", False)
            await asyncio.sleep(1.2)
            await shot(f'{LANG}_1_home')
            # 2 listening: amount question with the words being heard
            print('amount', await ev(WALK + f"('{LANG}', 'amount')"))
            word = {'mr': 'दोनशे', 'hi': 'दो सौ'}.get(LANG, '200')
            await ev(f"document.body.dataset.voice='listening'; window.bolki.ui.heard('{word}')", False)
            await asyncio.sleep(0.5)
            await shot(f'{LANG}_2_listening')
            # 3 confirm: the app is speaking the read-back
            await ev(f"document.body.dataset.voice='idle'; window.bolki.hear('{word}')", False)
            await asyncio.sleep(0.4)
            await ev("document.body.dataset.voice='speaking'; window.bolki.ui.said(window.bolki.flow().current.question === undefined ? '' : document.querySelector('.q').innerText.length ? (window.bolki.lang()==='mr' ? 'दोनशे रुपये, बरोबर?' : '200 rupees, correct?') : '')", False)
            await asyncio.sleep(0.6)
            await shot(f'{LANG}_3_speaking')
            await ev("document.body.dataset.voice='idle'", False)
            # 4 summary
            print('end', await ev(WALK + f"('{LANG}', 'end')"))
            await asyncio.sleep(1.2)
            await shot(f'{LANG}_4_summary')
            await shot(f'{LANG}_4_summary_full', full=True)
            await ev("location.hash='#/members'", False); await asyncio.sleep(0.6)
            await shot(f'{LANG}_5_members')
    finally:
        with open(os.path.join(OUT, 'errors.json'), 'w', encoding='utf-8') as f:
            json.dump(errs, f, ensure_ascii=False, indent=1)
        proc.terminate(); time.sleep(1)
        shutil.rmtree(prof, ignore_errors=True)

asyncio.run(main())
