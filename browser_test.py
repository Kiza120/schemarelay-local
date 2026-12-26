"""Offline Chromium desktop/mobile integration; no external URL is opened."""
import json, os, pathlib
from playwright.sync_api import sync_playwright, expect
ROOT=pathlib.Path(__file__).parent.resolve()
with sync_playwright() as pw:
    executable=os.getenv("CHROMIUM_PATH")
    for name,size in [("desktop",{"width":1440,"height":1080}),("mobile",{"width":390,"height":844})]:
        browser=pw.chromium.launch(executable_path=executable, args=["--no-sandbox","--disable-dev-shm-usage","--single-process","--disable-gpu","--disable-software-rasterizer","--disable-setuid-sandbox","--no-zygote"] if executable else [])
        page=browser.new_page(viewport=size,accept_downloads=True)
        errors=[]; requests=[]
        page.on("pageerror",lambda e: errors.append(str(e)))
        page.on("request",lambda r: requests.append(r.url) if r.url.startswith(("http:","https:")) else None)
        page.goto((ROOT/"index.html").as_uri())
        expect(page.locator("#status")).to_contain_text("Strict gate fails")
        assert page.locator(".card").count()==4
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        if name=="desktop":
            page.screenshot(path=str(ROOT/"dashboard.png"))
        page.locator("#provider").select_option("gemini")
        page.locator("#level").select_option("weakened")
        assert page.locator(".finding").count()==4
        page.locator("#portable").click()
        expect(page.locator("#status")).to_contain_text("No blocker or weakened finding")
        expect(page.locator("#cards")).to_contain_text("No checked findings")
        page.locator("#file").set_input_files(str(ROOT/"example.json"))
        expect(page.locator("#status")).to_contain_text("Strict gate fails")
        with page.expect_download() as grab:
            page.locator("#download").click()
        download=grab.value
        assert download.suggested_filename=="schemarelay-report.json"
        report=json.loads(download.path().read_text())
        assert len(report["summary"])==4 and report["summary"]["gemini"]["weakened"]==4
        page.locator("#source").fill("{")
        expect(page.locator("#download")).to_be_disabled()
        page.locator("#analyze").click()
        expect(page.locator("#error")).to_contain_text("Invalid JSON")
        page.locator("#source").fill(json.dumps({"type":"object","properties":{"<img src=x onerror=alert(1)>":{"type":"number","minimum":0}},"required":["<img src=x onerror=alert(1)>"],"additionalProperties":False}))
        page.locator("#provider").select_option("all")
        page.locator("#level").select_option("all")
        page.locator("#analyze").click()
        expect(page.locator("#findings")).to_contain_text("<img src=x onerror=alert(1)>")
        assert page.locator("img").count()==0
        assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        page.locator("#clear").click()
        expect(page.locator("#source")).to_have_value("")
        expect(page.locator("#download")).to_be_disabled()
        assert not errors,errors
        assert not requests,requests
        print(f"PASS {name}: load, profile/severity filters, local file, download, invalid input, escaped field, clear, no overflow/network/page errors")
        page.close()
        browser.close()
