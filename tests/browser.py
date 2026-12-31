from playwright.sync_api import sync_playwright, expect
from urllib.parse import unquote
import json, os, time, uuid

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get("CHROMIUM_BIN"))
    page = browser.new_page(has_touch=True, viewport={"width": 320, "height": 740})
    page.set_default_timeout(3500)
    page.on("pageerror", lambda e: print("ERROR", e))
    page.on("console", lambda e: print(e.text[:180]) if e.type == "error" else None)
    recipes = []
    books = []
    book = str(uuid.uuid4())

    delay = False

    def serve(route):
        if delay:
            time.sleep(.25)
        req = route.request
        if "/auth/v1/token" in req.url:
            return route.fulfill(
                json=dict(
                    access_token="test",
                    refresh_token="test",
                    provider_token="google-secret",
                    expires_in=3600,
                    token_type="bearer",
                    user=dict(email="test@example.net", id="test"),
                )
            )
        if "/auth/v1/logout" in req.url:
            return route.fulfill(status=204)
        if "functions/v1" in req.url:
            return route.fulfill(json={"path": str(uuid.uuid4())})
        if "storage/v1" in req.url:
            return route.fulfill(path="public/teriyaki.webp", content_type="image/webp")
        data = req.post_data_json
        a = data["action"]
        args = data["args"]
        if a == "list":
            res = books
        elif a == "create":
            books.append(dict(id=book, role="owner", name=args["name"]))
            res = book
        elif a == "open":
            res = dict(name="家のごはん", role="owner", recipes=recipes)
        elif a == "save":
            res = "one"
            recipes[:] = [
                dict(
                    data=args["data"],
                    changed="2026-12-28",
                    author="テスト",
                    id=res,
                    version=1,
                )
            ]
        elif a == "members":
            res = dict(people=[], pending=[])
        elif a == "invite":
            res = True
        else:
            raise Exception(a)
        route.fulfill(json=res)

    page.route("https://test.supabase.co/**", serve)
    page.goto("http://127.0.0.1:5174")
    page.get_by_text("Googleでログイン").wait_for()
    page.evaluate("navigator.serviceWorker.ready.then(()=>true)")
    print(
        "shell",
        page.evaluate(
            "caches.keys().then(async a=>(await (await caches.open(a[0])).keys()).map(r=>r.url))"
        ),
    )
    page.evaluate(
        "sessionStorage.setItem('my-cook-book-auth-code-verifier', JSON.stringify('example'))"
    )
    page.goto("http://127.0.0.1:5174/?code=mock-code")
    click = lambda t: page.get_by_text(t, exact=True).first.click()

    touch = page.context.new_cdp_session(page)

    def swipe(x, end, y=200, dy=0, cancel=False):
        for i in range(7):
            touch.send("Input.dispatchTouchEvent", dict(
                type="touchMove" if i else "touchStart",
                touchPoints=[dict(x=x+(end-x)*i/6, y=y+dy*i/6)]
            ))
        touch.send("Input.dispatchTouchEvent", dict(
            type="touchCancel" if cancel else "touchEnd", touchPoints=[]
        ))
        page.locator(".turning").wait_for(state="detached")

    def hold_and_reverse(y):
        def finger(kind, x):
            touch.send("Input.dispatchTouchEvent", dict(
                type=kind, touchPoints=[dict(x=x, y=y)] if x else []
            ))
        finger("touchStart", 260)
        for x in [235, 206, 180, 140, 100]:
            finger("touchMove", x)
        page.wait_for_timeout(80)
        leaves = page.locator(".turning > .leaf")
        assert leaves.count() == 2
        old, new = [leaves.nth(i).bounding_box() for i in range(2)]
        # A real turn uncovers a stationary sheet beneath the current one.
        assert abs(old["x"] - new["x"]) < 1
        assert abs(old["x"] - page.locator(".turning").bounding_box()["x"]) < 1
        clip = leaves.first.evaluate("el => getComputedStyle(el).clipPath")
        assert clip.startswith("polygon(")
        curl = page.locator(".turning > svg.curl")
        assert abs(curl.bounding_box()["width"] - old["width"]) < 1
        if page.locator(".step-deck").count():
            box = curl.bounding_box()
            controls = page.locator(".controls").bounding_box()
            assert abs(box["y"] + box["height"] - controls["y"]) < 1
        flap = curl.locator("path").first
        assert flap.evaluate("el => el.getBBox().width") > 10
        before = flap.get_attribute("d")
        finger("touchMove", 130)
        page.wait_for_timeout(60)
        assert flap.get_attribute("d") != before
        for x in [148, 210, 255]:
            finger("touchMove", x)
        finger("touchEnd", None)
        page.wait_for_timeout(300)
        assert not page.locator(".incoming, .curl").count()

    def check():
        page.wait_for_timeout(100)
        assert page.evaluate(
            "document.documentElement.scrollWidth<=innerWidth"
        ), page.locator("body").inner_text()[:120]

    try:
        page.get_by_placeholder("料理本の名前").fill("家のごはん")
        assert page.evaluate(
            "localStorage.getItem('my-cook-book-auth').includes('refresh_token') && !JSON.stringify({...localStorage, ...sessionStorage}).includes('google-secret')"
        )
        click("料理本を作る")
        click("レシピを書く")
        check()
        page.get_by_placeholder("例　鶏の照り焼き").fill("鶏の照り焼き")
        picker = page.get_by_role("combobox", name="分類")
        assert picker.input_value() == ""
        picker.select_option("主菜")
        page.get_by_label("何人分").fill("2")
        page.get_by_placeholder("材料名").fill("鶏肉")
        page.get_by_placeholder("分量").fill("300")
        page.get_by_label("単位", exact=True).select_option("g")
        page.locator("input[type=file]").first.set_input_files("public/teriyaki.webp")
        page.locator('img[alt="選択中の完成写真"]').wait_for()
        page.get_by_placeholder("作り方を書く").fill("焼く")
        click("手順を追加")
        page.get_by_placeholder("作り方を書く").last.fill("切る")
        page.get_by_label("上へ").click()
        click("この料理本に保存")
        page.get_by_label("人数を増やす").click()
        page.locator(".description .rubric").get_by_text("主菜").wait_for()
        assert recipes[0]["data"]["category"] == "主菜"
        page.get_by_text("450g").wait_for()
        check()
        # Shopping starts with nothing picked and never touches cooking checks.
        click("買い物メモを作る")
        sheet = page.locator("dialog.shopping")
        send = sheet.locator("button.primary")
        assert send.is_disabled()
        sheet.locator(".line input").check()
        check()
        page.context.route("https://memo0901-7138a.web.app/**", lambda r: r.fulfill(body="memo"))
        # The mocked login has no Google token, so saving falls back to the link.
        send.click()
        with page.expect_popup() as popup:
            sheet.get_by_role("button", name="家族めもを開いて保存").click()
        popup.value.wait_for_load_state()
        link = popup.value.url
        assert link.startswith("https://memo0901-7138a.web.app/#shopping=")
        assert json.loads(unquote(link.split("=", 1)[1])) == dict(
            v=1, title="鶏の照り焼き 3人分の買い物", items=["鶏肉 450g"]
        )
        popup.value.close()
        sheet.wait_for(state="detached")
        assert not page.locator(".pantry .check input").first.is_checked()
        print("shopping ok")
        click("作り始める")
        page.get_by_text("切る").wait_for()
        # A short, text-only step must still turn from the top of the paper
        # right down to the controls in portrait mode.
        for width, height in [(1067, 1440), (1024, 768), (320, 740)]:
            page.set_viewport_size(dict(width=width, height=height))
            page.wait_for_timeout(100)
            paper = page.locator(".step-deck").bounding_box()
            bar = page.locator(".controls").bounding_box()
            assert abs(paper["y"]) < 1
            assert abs(paper["y"] + paper["height"] - bar["y"]) < 1
            assert abs(bar["y"] + bar["height"] - height) < 1
            assert page.evaluate("document.documentElement.scrollHeight <= innerHeight+1")
            hold_and_reverse(340)
        assert page.locator(".instruction").inner_text() == "切る"
        swipe(250, 65, 340)
        page.locator(".instruction").get_by_text("焼く").wait_for()
        swipe(250, 65, 340)
        assert page.locator(".instruction").inner_text() == "焼く"
        swipe(65, 250, 340)
        page.locator(".instruction").get_by_text("切る").wait_for()
        click("次へ")
        page.locator(".incoming").wait_for(state="detached")
        click("材料")
        click("手順に戻る")
        click("完了")
        click("目次")
        check()
        page.get_by_label("一覧表示").click()
        page.get_by_label("並び順").select_option("time")
        page.get_by_label("料理名・材料で探す").fill("鶏肉")
        page.locator(".listing .recipe").wait_for()
        check()
        page.get_by_label("料理名・材料で探す").fill("玉ねぎ")
        click("検索条件を解除")
        page.get_by_label("写真表示").click()
        page.locator(".gallery .recipe").wait_for()
        page.get_by_label("共有", exact=True).click()
        page.get_by_placeholder("name@example.com").fill("a@example.com")
        click("招待リンクを作成")
        page.get_by_label("招待リンク", exact=True).wait_for()
        check()
        print("flow ok")
        touch.detach()
        page.context.set_offline(True)
        page.evaluate("sessionStorage.clear()")
        page.reload()
        page.get_by_text("オフラインです。", exact=False).wait_for()
        print("offline shell ok")
        page.context.set_offline(False)
        # Signed in across restarts, and signed out for good after logout.
        page.reload()
        page.locator(".recipe").first.wait_for()
        click("本棚")
        with page.expect_navigation():
            click("ログアウト")
        page.get_by_text("Googleでログイン").wait_for()
        assert page.evaluate("localStorage.length") == 0
        page.reload()
        page.get_by_text("Googleでログイン").wait_for()
        print("session ok")
        touch = page.context.new_cdp_session(page)
        delay = True
        for i in range(8):
            data = dict(recipes[0]["data"], title=f"生姜と新玉ねぎの香ばしい炊き込みごはん {i}", cover="", thumb="")
            data["category"] = ["ご飯", "ごはん", "家族の定番"][i % 3]
            if i == 0:
                data["ingredients"] = data["ingredients"] + [
                    dict(data["ingredients"][0], name=name)
                    for name in ["卵", "みりん", "しょうゆ", "玉ねぎ", "砂糖", "酒"]
                ]
            recipes.append(dict(recipes[0], id=str(i), data=data))
        page.add_init_script("""window.trace=[];
          function sample(){
            const state = [
              document.querySelector('#app>main')?.className,
              document.querySelector('.landing')?'login':'',
              document.querySelector('.arrival')?'arrival':'',
              document.querySelectorAll('.recipe').length,
              document.querySelector('.picture img')?'photo':''
            ].join(' ').trim();
            if(state!==window.lastState){
              window.trace.push([Math.round(performance.now()),state]);
              window.lastState=state;
            }
            requestAnimationFrame(sample);
          }
          requestAnimationFrame(sample);
        """)
        page.evaluate(
            "sessionStorage.setItem('my-cook-book-auth-code-verifier', JSON.stringify('example'))"
        )
        page.goto("http://127.0.0.1:5174/?code=mock-code")
        page.locator(".gallery .picture img").first.wait_for()
        page.wait_for_timeout(350)
        trace = page.evaluate("window.trace")
        print("arrival", trace)
        assert any("index" in s for _, s in trace)
        assert all("login" not in s and "shelf" not in s and
                   ("index" not in s or "9" in s) for _, s in trace)
        # Sample the actual painted title box, including when the photo arrives.
        def check_title(item, photo=False):
            page.evaluate("""() => {
              window.titleFrames = [];
              function measure(){
                const title = document.querySelector('.description h2');
                if (title) {
                  const {x,y,width,height} = title.getBoundingClientRect();
                  titleFrames.push([x,y,width,height,getComputedStyle(title).viewTransitionName]);
                }
                window.titleFrame = requestAnimationFrame(measure);
              }
              measure();
            }""")
            item.click()
            page.locator(".description h2").wait_for()
            if photo:
                page.locator(".front img").wait_for()
            page.wait_for_timeout(300)
            frames = page.evaluate("() => {cancelAnimationFrame(titleFrame); return titleFrames}")
            assert len(frames) > 1 and all(f == frames[0] for f in frames), frames
            assert frames[0][-1] == "none", frames[0]
            print("stable title", len(frames), frames[0])

        check_title(page.locator(".recipe").first, photo=True)
        delay = False
        page.get_by_label("人数を増やす").click()
        page.locator(".check input").first.check()
        page.evaluate("scrollTo(0,0)")
        for a,b,dy,cancelled in [(7,170,0,False),(70,250,0,False),
                                  (250,225,0,False),(250,65,0,True),
                                  (250,180,160,False)]:
            swipe(a,b,dy=dy,cancel=cancelled)
            assert page.locator(".description h2").inner_text() == recipes[0]["data"]["title"]
        hold_and_reverse(200)
        assert page.locator(".check input").first.is_checked()
        swipe(250,65)
        assert page.locator(".description h2").inner_text() == recipes[1]["data"]["title"]
        swipe(65,250)
        assert page.locator(".check input").first.is_checked()
        page.get_by_text("450g").wait_for()
        page.get_by_label("次のレシピ").click()
        page.locator(".incoming").wait_for(state="detached")
        page.get_by_label("前のレシピ").click()
        page.locator(".incoming").wait_for(state="detached")
        page.emulate_media(reduced_motion="reduce")
        swipe(250,65)
        assert page.locator(".description h2").inner_text() == recipes[1]["data"]["title"]
        swipe(65,250)
        page.emulate_media(reduced_motion="no-preference")
        print("swipe ok")
        click("目次")
        tabs = page.locator(".cats button")
        tabs.first.wait_for()
        assert [name.strip() for name in tabs.all_text_contents()] == ["すべて", "ご飯", "主菜", "家族の定番"]
        click("ご飯")
        expect(page.locator(".recipe")).to_have_count(6)
        click("すべて")
        expect(page.locator(".recipe")).to_have_count(9)
        click("材料から探す")
        query = page.get_by_label("材料名で探す")
        query.fill("鶏肉　タマネギ")
        assert page.locator(".recipe").count() == 1
        assert page.locator(".matched-food").inner_text() == "鶏肉、玉ねぎ"
        query.fill("")
        page.get_by_label("鶏肉を選ぶ").click()
        page.get_by_label("玉ねぎを選ぶ").click()
        check()
        page.locator(".recipe").click()
        click("目次")
        page.get_by_label("玉ねぎを外す").click()
        assert page.locator(".recipe").count() == 9
        click("条件をクリア")
        click("材料から探す")
        print("ingredients ok")
        page.locator(".gallery .picture img").first.wait_for()
        last = page.locator(".recipe").last
        last.scroll_into_view_if_needed()
        old = page.evaluate("scrollY")
        assert old > 0
        check_title(last)
        click("目次")
        page.wait_for_timeout(500)
        assert abs(page.evaluate("scrollY") - old) < 2
        page.evaluate("document.querySelectorAll('.recipe').forEach(r=>r.click())")
        page.locator(".description h2").wait_for()
        assert page.locator(".description h2").inner_text() == recipes[-1]["data"]["title"]
        page.emulate_media(reduced_motion="reduce")
        click("目次")
        last.wait_for()
        print("navigation ok")
        page.locator(".recipe").nth(3).click()
        click("編集")
        assert picker.input_value() == "家族の定番"
        picker.select_option("副菜")
        assert picker.input_value() == "副菜"
        print("category edit ok")
        # Old free-form units survive, and seasonings move into named groups.
        page.set_viewport_size(dict(width=390, height=844))
        foods = page.locator("[data-row]")
        unit = page.get_by_label("単位", exact=True)
        amount = page.get_by_label("分量")
        bundle = page.get_by_label("まとまり", exact=True)
        for _ in range(foods.count() - 1):
            page.get_by_role("button", name="削除", exact=True).last.click()
        foods.first.fill("鶏肉")
        amount.first.fill("300")
        unit.first.select_option("g")

        def add(button, name, value, choice):
            click(button)
            row = page.locator(".line", has=page.locator("[data-row]:focus"))
            row.get_by_label("材料名").fill(name)
            row.get_by_label("単位", exact=True).select_option(choice)
            if value:
                row.get_by_label("分量").fill(value)

        add("材料を追加", "しょうゆ", "1/2", "大さじ")
        add("材料を追加", "塩", "", "少々")
        add("材料を追加", "にんにく", "1", "自分で入力")
        page.get_by_label("単位を入力").fill("かけ")
        bundle.nth(1).select_option("＋ 新しいまとまり")
        page.get_by_label("まとまりの名前").wait_for()
        assert page.get_by_label("まとまりの名前").input_value() == "A"
        add("Aに材料を追加", "みりん", "1", "大さじ")
        click("まとまりを追加")
        page.get_by_label("まとまりの名前").last.fill("たれ")
        bundle.nth(1).select_option("たれ")
        for width in (320, 390):
            page.set_viewport_size(dict(width=width, height=844))
            check()
        # The tools stay beside the checkbox on a phone.
        first = page.locator(".line").first
        assert abs(first.locator(".check").bounding_box()["y"] - first.locator(".row-tools").bounding_box()["y"]) < 12
        click("この料理本に保存")
        page.locator(".description").wait_for()
        saved = recipes[0]["data"]["ingredients"]
        assert [(i["name"], i["amount"], i["unit"], i.get("group")) for i in saved] == [
            ("鶏肉", "300", "g", None),
            ("にんにく", "1", "かけ", None),
            ("しょうゆ", "1/2", "大さじ", "A"),
            ("みりん", "1", "大さじ", "A"),
            ("塩", "少々", "", "たれ"),
        ], saved
        assert page.locator(".pantry h4").all_inner_texts() == ["（A）", "たれ"]
        page.get_by_label("みりん").check()
        assert page.locator(".pantry h3 small").inner_text() == "1 / 5"
        check()
        # Editing again shows the same choices; removing a frame keeps its food.
        click("編集")
        assert unit.evaluate_all("l=>l.map(e=>e.value)") == ["g", "custom", "大さじ", "大さじ", "少々"]
        assert page.get_by_label("単位を入力").input_value() == "かけ"
        page.get_by_role("button", name="枠を外す").first.click()
        assert foods.count() == 5 and bundle.nth(3).input_value() == "0"
        print("groups ok")
        # Long press on the grip reorders; a flick does not. Frames can be crossed.
        page.set_viewport_size(dict(width=390, height=844))
        names = lambda: foods.evaluate_all("l=>l.map(e=>e.value)")
        grips = page.locator(".grip")
        cdp = page.context.new_cdp_session(page)

        def finger(kind, x=0, y=0):
            points = [] if kind == "touchEnd" else [dict(x=x, y=y)]
            cdp.send("Input.dispatchTouchEvent", dict(type=kind, touchPoints=points))

        def drag(source, y, hold=260, settle=0):
            box = grips.nth(source).bounding_box()
            x, y0 = box["x"] + box["width"] / 2, box["y"] + box["height"] / 2
            finger("touchStart", x, y0)
            page.wait_for_timeout(hold)
            for n in range(1, 7):
                finger("touchMove", x, y0 + (y - y0) * n / 6)
                page.wait_for_timeout(20)
            page.wait_for_timeout(settle)
            check()
            finger("touchEnd")
            page.wait_for_timeout(120)

        def top(row):
            return grips.nth(row).bounding_box()["y"]

        def center(row):
            grips.nth(row).evaluate("e=>e.scrollIntoView({block:'center'})")
            page.wait_for_timeout(100)

        assert names() == ["鶏肉", "にんにく", "しょうゆ", "みりん", "塩"]
        center(1)
        drag(0, top(2) - 5, hold=20)
        assert names() == ["鶏肉", "にんにく", "しょうゆ", "みりん", "塩"]
        center(1)
        drag(0, top(2) - 5)
        assert names() == ["にんにく", "鶏肉", "しょうゆ", "みりん", "塩"], names()
        center(2)
        drag(0, page.get_by_label("まとまりの名前").bounding_box()["y"] + 15, settle=60)
        assert names() == ["鶏肉", "しょうゆ", "みりん", "にんにく", "塩"], names()
        assert bundle.nth(3).evaluate("e=>e.selectedOptions[0].text.trim()") == "たれ"
        # Holding at the edge scrolls the page, all the way back to the top.
        center(4)
        drag(4, 20, settle=2500)
        assert names()[0] == "塩" and bundle.first.input_value() == "0", names()
        grips.first.press("ArrowDown")
        assert names()[:2] == ["鶏肉", "塩"]
        click("この料理本に保存")
        page.locator(".description").wait_for()
        assert [i["name"] for i in recipes[0]["data"]["ingredients"]] == [
            "鶏肉", "塩", "しょうゆ", "みりん", "にんにく"
        ]
        print("sorting ok")
    except Exception:
        print(page.locator("body").inner_text()[:450])
        raise
