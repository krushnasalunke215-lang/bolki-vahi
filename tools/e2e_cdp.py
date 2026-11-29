"""End-to-end check in a hidden Edge browser: run a full meeting in each language through window.bolki.hear(),
and take screenshots. Usage: python tools/e2e_cdp.py <base_url> <out_dir> [langs, e.g. mr,hi,ta]
Needs: Microsoft Edge, Python package `websockets`. The Edge path below is for Windows."""
import asyncio, base64, json, os, random, shutil, subprocess, sys, time, urllib.request
import websockets

EDGE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
BASE = sys.argv[1].rstrip('/') if len(sys.argv) > 1 else 'http://localhost:8091'
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.environ.get('TEMP', '.'), 'bv_e2e')
LANGS = (sys.argv[3] if len(sys.argv) > 3 else 'mr,hi,en,bn,ta,te,kn,gu,ml,pa,or').split(',')
os.makedirs(OUT, exist_ok=True)
port = 9400 + random.randint(0, 400)
prof = os.path.join(os.environ.get('TEMP', '.'), f'edge_bv_{random.randint(0, 99999)}')

DRIVER = r"""
(async (LANG) => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  // A yield that hidden tabs do not slow down (headless Edge marks the tab hidden after a while).
  const tick = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); });
  if (window.bolki.flow()) window.bolki.flow().stop();
  location.hash = '#/';
  await sleep(200);
  window.bolki.setLang(LANG === 'mr' ? 'hi' : 'mr');   // switching twice gives a fresh demo group
  await sleep(200);
  window.bolki.setLang(LANG);
  await sleep(400);
  const s = window.bolki.sample();
  const names = window.bolki.store.group.members.map(m => m.name);
  const W = LANG === 'mr' ? { sav: 'दोनशे', sav2: 'तीनशे', rep: 'पाचशे पन्नास', loan: 'तीन हजार' }
          : LANG === 'hi' ? { sav: 'दो सौ', sav2: 'तीन सौ', rep: 'साढ़े पाँच सौ', loan: 'तीन हज़ार' }
          : { sav: '200', sav2: '300', rep: '550', loan: '3000' };
  const log = [];
  let loanAsked = 0, balAsked = 0, n = 0;
  document.querySelector('[data-act=start]').click();
  const t0 = performance.now();
  while (performance.now() - t0 < 30000) {
    await tick();
    if (location.hash.startsWith('#/summary')) break;
    const f = window.bolki.flow();
    if (!f || !f.pending || !f.current) continue;
    const v = f.current;
    const who = v.member ? v.member.name : '';
    let say = '';
    if (v.kind === 'presence') say = (n++ === 9) ? (document.querySelector('[data-act=absent] .mr') || {}).innerText : s.present;
    else if (v.kind === 'amount' && v.stage === 'sav') say = who === names[1] ? W.sav2 : W.sav;
    else if (v.kind === 'amount' && v.stage === 'rep') say = W.rep;
    else if (v.kind === 'amount' && v.stage === 'cash') { const m = (v.question || '').match(/₹([\d,]+)/); say = m ? m[1].replace(/,/g, '') : s.next; }
    else if (v.kind === 'amount') say = s.next;
    else if (v.kind === 'yesno') say = s.yes;
    else if (v.kind === 'name') say = loanAsked++ === 0 ? names[3] + ' ' + W.loan : s.next;
    else if (v.kind === 'balance') say = balAsked++ === 0 ? names[0].split(' ')[0] : s.end;
    else if (v.kind === 'paused') say = s.next;
    log.push([v.stage, v.kind, who, v.question || '', say]);
    window.bolki.hear(say);
  }
  await sleep(300);
  const g = window.bolki.store.group;
  const mt = g.meetings[g.meetings.length - 1];
  const sum = t => mt.entries.filter(e => e.type === t).reduce((a, e) => a + e.amount, 0);
  return JSON.stringify({ lang: LANG, hash: location.hash, steps: log.length, closed: mt.status,
    present: Object.values(mt.attendance).filter(Boolean).length, savings: sum('savings'), repaid: sum('repayment'), interest: sum('interest'),
    loan: sum('loan'), counted: mt.cashCounted, log: log.slice(-6), page: document.querySelector('#view').innerText.slice(0, 600) });
})
"""

async def main():
    proc = subprocess.Popen([EDGE, '--headless=new', '--disable-gpu', f'--remote-debugging-port={port}', f'--user-data-dir={prof}',
                             '--window-size=412,915', 'about:blank'])
    results, errs = [], []
    try:
        for _ in range(60):
            try:
                tabs = json.loads(urllib.request.urlopen(f'http://127.0.0.1:{port}/json').read()); break
            except Exception:
                time.sleep(0.5)
        page = [t for t in tabs if t.get('type') == 'page'][0]
        async with websockets.connect(page['webSocketDebuggerUrl'], max_size=60_000_000) as ws:
            mid = 0
            events = []
            async def call(method, params=None):
                nonlocal mid
                mid += 1; my = mid
                await ws.send(json.dumps({'id': my, 'method': method, 'params': params or {}}))
                while True:
                    msg = json.loads(await ws.recv())
                    if msg.get('id') == my:
                        return msg
                    if msg.get('method') in ('Runtime.exceptionThrown', 'Runtime.consoleAPICalled', 'Log.entryAdded'):
                        events.append(msg)
            async def ev(js, wait=True):
                r = await call('Runtime.evaluate', {'expression': js, 'awaitPromise': wait, 'returnByValue': True})
                return r['result'].get('result', {}).get('value')
            async def shot(name):
                r = await call('Page.captureScreenshot', {'format': 'jpeg', 'quality': 70})
                with open(os.path.join(OUT, name + '.jpg'), 'wb') as f:
                    f.write(base64.b64decode(r['result']['data']))
            await call('Runtime.enable'); await call('Log.enable'); await call('Page.enable')
            await call('Emulation.setDeviceMetricsOverride', {'width': 412, 'height': 915, 'deviceScaleFactor': 1, 'mobile': True})
            await call('Page.navigate', {'url': BASE + '/?fast=1'})
            for _ in range(40):  # wait until the app has booted (slower on a real network)
                await asyncio.sleep(0.5)
                if await ev('!!(window.bolki && document.querySelector("[data-act=start]"))', False):
                    break
            for lang in LANGS:
                try:
                    res = await asyncio.wait_for(ev(DRIVER + f"('{lang}')"), 60)
                except asyncio.TimeoutError:
                    try:
                        diag = await asyncio.wait_for(ev("JSON.stringify({hash: location.hash, vis: document.visibilityState, lang: window.bolki.lang(), "
                                                         "running: !!(window.bolki.flow() && window.bolki.flow().running), pending: !!(window.bolki.flow() && window.bolki.flow().pending), "
                                                         "kind: window.bolki.flow() && window.bolki.flow().current && window.bolki.flow().current.kind, "
                                                         "stage: window.bolki.flow() && window.bolki.flow().current && window.bolki.flow().current.stage})", False), 5)
                    except asyncio.TimeoutError:
                        diag = 'page frozen'
                    results.append({'lang': lang, 'error': 'timeout: ' + str(diag)})
                    break
                results.append(json.loads(res) if isinstance(res, str) else {'lang': lang, 'error': str(res)})
                await asyncio.sleep(0.5)
                if lang in ('mr', 'ta'):
                    await shot(f'{lang}_3_summary')
                    await ev("location.hash='#/'", False); await asyncio.sleep(0.6)
                    await shot(f'{lang}_1_home')
                    await ev("document.querySelector('[data-act=start]').click()", False); await asyncio.sleep(0.5)
                    await ev("window.bolki.hear(window.bolki.sample().present)", False); await asyncio.sleep(0.5)
                    await shot(f'{lang}_2_meeting')
                    await ev("window.bolki.flow() && window.bolki.flow().stop(); location.hash='#/'", False); await asyncio.sleep(0.4)
            for _ in range(20):
                try:
                    msg = json.loads(await asyncio.wait_for(ws.recv(), 0.2))
                    if msg.get('method') in ('Runtime.exceptionThrown', 'Runtime.consoleAPICalled', 'Log.entryAdded'):
                        events.append(msg)
                except asyncio.TimeoutError:
                    break
            for e in events:
                p = e.get('params', {})
                if e['method'] == 'Runtime.exceptionThrown':
                    errs.append('EXC ' + json.dumps(p.get('exceptionDetails', {}), ensure_ascii=False)[:400])
                elif e['method'] == 'Runtime.consoleAPICalled' and p.get('type') in ('error', 'warning'):
                    errs.append('CONSOLE ' + ' '.join(str(a.get('value', a.get('description', ''))) for a in p.get('args', []))[:300])
                elif e['method'] == 'Log.entryAdded' and p.get('entry', {}).get('level') == 'error':
                    errs.append('LOG ' + p['entry'].get('text', '')[:300])
    finally:
        with open(os.path.join(OUT, 'result.json'), 'w', encoding='utf-8') as f:
            json.dump({'runs': results, 'errors': errs}, f, ensure_ascii=False, indent=1)
        proc.terminate()
        time.sleep(1)
        shutil.rmtree(prof, ignore_errors=True)

asyncio.run(main())
