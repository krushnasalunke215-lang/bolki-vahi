"""End-to-end check in a hidden Edge browser: run a full meeting through window.bolki.hear() and screenshot the screens.
Usage: python tools/e2e_cdp.py <base_url> <out_dir>
Needs: Microsoft Edge, Python package `websockets`. Windows paths below are for the developer's laptop."""
import asyncio, base64, json, os, random, shutil, subprocess, sys, time, urllib.request
import websockets

EDGE = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
BASE = sys.argv[1].rstrip('/') if len(sys.argv) > 1 else 'http://localhost:8091'
OUT = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.environ.get('TEMP', '.'), 'bv_e2e')
os.makedirs(OUT, exist_ok=True)
port = 9400 + random.randint(0, 400)
prof = os.path.join(os.environ.get('TEMP', '.'), f'edge_bv_{random.randint(0, 99999)}')

DRIVER = r"""
(async () => {
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const log = [];
  let loanAsked = 0, balAsked = 0, n = 0;
  document.querySelector('[data-act=start]').click();
  for (let i = 0; i < 400; i++) {
    await sleep(40);
    if (location.hash.startsWith('#/summary')) break;
    const f = window.bolki.flow();
    if (!f || !f.pending || !f.current) continue;
    const v = f.current;
    const who = v.member ? v.member.name : '';
    let say = '';
    if (v.kind === 'presence') say = (n++ === 9) ? 'नाही' : 'हजर';
    else if (v.kind === 'amount' && v.stage === 'sav') say = who.startsWith('मीना') ? 'तीनशे' : 'दोनशे';
    else if (v.kind === 'amount' && v.stage === 'rep') say = 'पाचशे पन्नास';
    else if (v.kind === 'amount' && v.stage === 'cash') { const m = (v.question || '').match(/₹(\d+)/); say = m ? m[1] : 'पुढे'; }
    else if (v.kind === 'amount') say = 'पुढे';
    else if (v.kind === 'yesno') say = 'हो';
    else if (v.kind === 'name') say = loanAsked++ === 0 ? 'लता शिंदे तीन हजार' : 'पुढे';
    else if (v.kind === 'balance') say = balAsked++ === 0 ? 'सुनीताताई' : 'बैठक संपली';
    else if (v.kind === 'paused') say = 'पुढे';
    log.push([v.stage, v.kind, who, v.question || '', say]);
    window.bolki.hear(say);
  }
  await sleep(300);
  return JSON.stringify({ hash: location.hash, steps: log.length, log, page: document.querySelector('#view').innerText.slice(0, 3000) });
})()
"""

async def main():
    proc = subprocess.Popen([EDGE, '--headless=new', '--disable-gpu', f'--remote-debugging-port={port}', f'--user-data-dir={prof}',
                             '--window-size=412,915', '--lang=mr-IN', 'about:blank'])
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
            async def shot(name):
                r = await call('Page.captureScreenshot', {'format': 'jpeg', 'quality': 70})
                with open(os.path.join(OUT, name + '.jpg'), 'wb') as f:
                    f.write(base64.b64decode(r['result']['data']))
            await call('Runtime.enable'); await call('Log.enable'); await call('Page.enable')
            await call('Emulation.setDeviceMetricsOverride', {'width': 412, 'height': 915, 'deviceScaleFactor': 1, 'mobile': True})
            await call('Page.navigate', {'url': BASE + '/?fast=1'})
            await asyncio.sleep(3)
            await shot('1_home')
            home = (await call('Runtime.evaluate', {'expression': "document.querySelector('#view').innerText", 'returnByValue': True}))['result']['result'].get('value', '')
            r = await call('Runtime.evaluate', {'expression': DRIVER, 'awaitPromise': True, 'returnByValue': True})
            res = r['result']['result'].get('value') or json.dumps(r['result'])
            await asyncio.sleep(1)
            await shot('3_summary')
            # a meeting screen for the screenshot set
            await call('Runtime.evaluate', {'expression': "location.hash='#/'", 'returnByValue': True})
            await asyncio.sleep(0.8)
            await call('Runtime.evaluate', {'expression': "document.querySelector('[data-act=start]').click()", 'returnByValue': True})
            await asyncio.sleep(0.6)
            await call('Runtime.evaluate', {'expression': "window.bolki.hear('हजर')", 'returnByValue': True})
            await asyncio.sleep(0.6)
            await shot('2_meeting')
            await call('Runtime.evaluate', {'expression': "location.hash='#/members'", 'returnByValue': True})
            await asyncio.sleep(0.8)
            await shot('4_members')
            for _ in range(20):
                try:
                    msg = json.loads(await asyncio.wait_for(ws.recv(), 0.2))
                    if msg.get('method') in ('Runtime.exceptionThrown', 'Runtime.consoleAPICalled', 'Log.entryAdded'):
                        events.append(msg)
                except asyncio.TimeoutError:
                    break
            errs = []
            for e in events:
                p = e.get('params', {})
                if e['method'] == 'Runtime.exceptionThrown':
                    errs.append('EXC ' + json.dumps(p.get('exceptionDetails', {}), ensure_ascii=False)[:400])
                elif e['method'] == 'Runtime.consoleAPICalled' and p.get('type') in ('error', 'warning'):
                    errs.append('CONSOLE ' + ' '.join(str(a.get('value', a.get('description', ''))) for a in p.get('args', []))[:300])
                elif e['method'] == 'Log.entryAdded' and p.get('entry', {}).get('level') == 'error':
                    errs.append('LOG ' + p['entry'].get('text', '')[:300])
            with open(os.path.join(OUT, 'result.json'), 'w', encoding='utf-8') as f:
                json.dump({'home': home[:1500], 'run': json.loads(res) if res.startswith('{') else res, 'errors': errs}, f, ensure_ascii=False, indent=1)
    finally:
        proc.terminate()
        time.sleep(1)
        shutil.rmtree(prof, ignore_errors=True)

asyncio.run(main())
