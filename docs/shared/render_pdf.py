"""Render a documentation HTML file to PDF with Chromium (waits for the Mermaid diagrams to draw).

usage: python docs/shared/render_pdf.py docs/developer/src/developer.html docs/developer/School_ERP_Developer_Documentation.pdf "School ERP — Developer Documentation"
"""
import pathlib
import sys

from playwright.sync_api import sync_playwright

src, out, title = pathlib.Path(sys.argv[1]).resolve(), pathlib.Path(sys.argv[2]).resolve(), sys.argv[3]

FOOTER = f"""<div style="width:100%;font-size:8px;color:#5b6b62;padding:0 15mm;display:flex;justify-content:space-between;font-family:Segoe UI,Arial">
<span>{title}</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>"""

with sync_playwright() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page(viewport={"width": 1100, "height": 1500})
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto(src.as_uri(), wait_until="networkidle")
    if page.locator(".mermaid").count():
        # every diagram is either drawn (svg) or reported as a syntax error
        page.wait_for_function("[...document.querySelectorAll('.mermaid')].every(d => d.querySelector('svg') || d.dataset.processed)", timeout=60000)
        bad = page.evaluate("[...document.querySelectorAll('.mermaid')].map((d,i)=>[i, d.innerText.includes('Syntax error')]).filter(x=>x[1]).map(x=>x[0])")
        if bad:
            print("Mermaid syntax errors in diagrams:", bad)
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(800)
    # grow small diagrams to use the page: fit width (680 px ~ A4 text width) and height (900 px), at most 1.9x
    page.evaluate("""() => document.querySelectorAll('.mermaid svg').forEach(svg => {
        const vb = (svg.getAttribute('viewBox') || '').split(/[\\s,]+/).map(Number);
        if (vb.length !== 4 || !vb[2]) return;
        const [w, h] = [vb[2], vb[3]];
        const limitH = svg.closest('.two') ? 440 : 960, limitW = svg.closest('.two') ? 330 : 680;
        const k = Math.min(limitW / w, limitH / h, 1.9);
        svg.style.maxWidth = 'none'; svg.style.maxHeight = 'none';
        svg.setAttribute('width', Math.round(w * k)); svg.setAttribute('height', Math.round(h * k));
        svg.style.width = Math.round(w * k) + 'px'; svg.style.height = Math.round(h * k) + 'px';
    })""")
    page.pdf(path=str(out), format="A4", print_background=True, display_header_footer=True,
             header_template="<div></div>", footer_template=FOOTER,
             margin={"top": "14mm", "bottom": "16mm", "left": "14mm", "right": "14mm"})
    browser.close()
    if errors:
        print("page errors:", errors)
print("wrote", out)
