"""Build a before/after comparison page (single HTML, images embedded) for an Artifact.

usage:
  python compare.py out.html "Page title" "Lead sentence" "Label|before.png|after.png" ["Label|before|after" ...]
  A before of "-" shows the after shot alone, captioned "Yeni" (for brand-new screens).

Each screenshot is cropped to the first phone screen (width x 2.16), scaled to 390px
wide and embedded as JPEG, so a page with 4 pairs stays well under 1 MB.
Labels and captions are Turkish because the user reads these pages.
"""
import base64, io, sys, html
from PIL import Image

def enc(path):
    im = Image.open(path).convert('RGB')
    w, h = im.size
    im = im.crop((0, 0, w, min(h, int(w * 2.16))))
    im = im.resize((390, int(im.size[1] * 390 / w)))
    buf = io.BytesIO()
    im.save(buf, 'JPEG', quality=82)
    return 'data:image/jpeg;base64,' + base64.b64encode(buf.getvalue()).decode()

def main():
    if len(sys.argv) < 5:
        print(__doc__); sys.exit(1)
    out, title, lead = sys.argv[1], sys.argv[2], sys.argv[3]
    cards = []
    for spec in sys.argv[4:]:
        label, before, after = spec.split('|')
        l = html.escape(label)
        if before == '-':  # brand-new screen, nothing to compare against
            cards.append(
                '<section class="pair"><h2>%s</h2><div class="shots">'
                '<figure><figcaption class="new">Yeni</figcaption><img src="%s" alt="%s"></figure>'
                '</div></section>' % (l, enc(after), l))
            continue
        cards.append(
            '<section class="pair"><h2>%s</h2><div class="shots">'
            '<figure><figcaption>Önce</figcaption><img src="%s" alt="%s, önce"></figure>'
            '<figure><figcaption class="new">Sonra</figcaption><img src="%s" alt="%s, sonra"></figure>'
            '</div></section>' % (l, enc(before), l, enc(after), l))
    page = (
        '<title>%s</title>\n'
        '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cinzel:wght@700&family=Manrope:wght@400;600;800&display=swap">\n'
        '<style>\n'
        '/* One row per screen, before/after side by side, stacked on narrow screens. Single dark look matching the app. */\n'
        ':root{--bg:#0b0906;--card:#15100b;--t:#f2e6d0;--t2:rgba(230,213,180,.62);--gold:#e3bc6a;--b:rgba(196,155,92,.18);color-scheme:dark}\n'
        '*{box-sizing:border-box}\n'
        'body{margin:0;background:var(--bg);color:var(--t);font-family:Manrope,system-ui,sans-serif;padding:28px 16px 48px}\n'
        '.wrap{max-width:900px;margin:0 auto;display:flex;flex-direction:column;gap:22px}\n'
        'h1{font-family:Cinzel,Georgia,serif;color:var(--gold);font-size:clamp(22px,4vw,28px);margin:0;text-wrap:balance}\n'
        '.lead{color:var(--t2);font-size:14px;line-height:1.6;margin:6px 0 0;max-width:66ch}\n'
        '.pair{background:var(--card);border:1px solid var(--b);border-radius:18px;padding:16px}\n'
        'h2{font-size:13px;font-weight:800;letter-spacing:1px;text-transform:uppercase;color:var(--gold);margin:0 0 12px}\n'
        '.shots{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%%,260px),1fr));gap:14px}\n'
        'figure{margin:0;display:flex;flex-direction:column;gap:8px;min-width:0}\n'
        'figcaption{font-size:12px;font-weight:800;color:var(--t2);text-transform:uppercase;letter-spacing:.8px}\n'
        'figcaption.new{color:#a6cf9c}\n'
        'img{width:100%%;max-width:100%%;border-radius:14px;border:1px solid var(--b);display:block}\n'
        '</style>\n'
        '<div class="wrap"><header><h1>%s</h1><p class="lead">%s</p></header>%s</div>\n'
    ) % (html.escape(title), html.escape(title), html.escape(lead), ''.join(cards))
    with open(out, 'w', encoding='utf-8') as f:
        f.write(page)
    print('wrote', out, len(page), 'bytes')

if __name__ == '__main__':
    main()
