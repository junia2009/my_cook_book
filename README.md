# わが家の料理帖

家族や友人と使う、招待制の料理本 PWA。Vue 3、TypeScript、Supabase を利用します。[要件案](docs/requirements.md) · [スマホのログイン画面](docs/login.jpg) · [目次の表示例](docs/contents.jpg)

## 使い方

1. Google でログインし、本棚から料理本を作成します。新規作成は下記の登録者に限定しています。
2. 「レシピを書く」で完成写真、材料、手順と写真を保存します。分量に「1/2」と入れ、単位は「大さじ」などから選びます。「少々」「適量」は分量なしで選べ、一覧にない単位は「自分で入力」で書けます。合わせ調味料などは「まとまりを追加」で A や「たれ」にまとめられます。左の ≡ を長押しすると、順番やまとまりを変えられます。
3. 目次の共有ボタンで相手の Google メールと権限を指定し、リンクを本人に渡します。自動送信はしません。リンクは72時間有効で、本人が承諾すると失効します。
4. 「作り始める」で工程ごとに表示します。人数の調整、材料チェック、点灯維持は端末上の一時操作です。通信が必要です。
5. 「買い物メモを作る」で買いたい材料を選ぶと、人数調整後の分量で[家族めも](https://github.com/junia2009/family-memo)の買い物リストに保存します。買い残しのあるリスト（題名に「買い物」などが入った手書きのメモで、未チェックの項目があるものも含む）があればそこに追加し、なければ新しく作ります。家族めもの利用を許可された人だけが使えます。直接保存できないときは、家族めもを開いて保存する方法に切り替えられます。

## 開発

Node.js 24 を使います。npm ci、npm test を順に実行します。npm run dev でローカル起動できます。設定が空の場合、開発サーバーはログイン画面まで表示します。本番ビルドは接続先と公開用キーの両方が必要です。形式チェックは接続成功を保証しません。実データを扱う前に検証用プロジェクトを用意してください。

## 接続設定

1. 専用の Supabase プロジェクトで [Google 認証](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) のみを有効にし、匿名、メール、他のプロバイダーは無効化します。Google 側に Supabase の認証コールバック URL を登録します。Auth の Site URL とリダイレクト許可先にアプリの正確な HTTPS URL（末尾の / を含む）を設定します。開発時は localhost の対象 URL も登録します。
2. [マイグレーション](supabase/migrations) をファイル名順に新規 DB に適用します。cookbook と cookbook_api スキーマは Data API に公開しません。専用の非公開バケットを作成します。既存の広範囲な Storage ポリシーと混在させないでください。
3. SQL Editor で下記のダミーアドレスを作成者の Google メールに替えて実行します。実アドレスは Git に保存しません。招待されるだけの人は登録不要です。作成者リストから外しても既存の所有権は残ります。

```sql
insert into cookbook.creators(email) values(lower('owner@example.com')) on conflict do nothing;
```

作成者登録後、管理者として [検証用 SQL](supabase/verify.sql) を実行します。全項目が true になることを確認します。この検査は既定の専用スキーマとバケットの基本設定を対象とします。Google 認証や追加ポリシーの有無、実際の権限別の動作は別途確認してください。

4. Supabase CLI で対象プロジェクトをリンクし、Edge Functions のシークレットに APP_ORIGIN（例 https://cook.example.com、末尾の / なし）と CLEANUP_SECRET（専用のランダムな32バイト以上の秘密値）を設定して `supabase functions deploy photo` を実行します。関数内で Google ユーザーの JWT を getUser と DB で検査します。プロジェクト側で関数用の標準環境変数 SUPABASE_URL、SUPABASE_ANON_KEY、SUPABASE_SERVICE_ROLE_KEY が利用できることを確認してください。
5. 管理者専用のスケジューラーから毎日、関数 URL /functions/v1/photo 宛てに Authorization ヘッダーを Bearer と CLEANUP_SECRET の値で指定して POST します。秘密値はサーバーの秘密ストアに保管します。processed が100なら再実行します。期限切れ招待、30日経過したごみ箱、90日経過した操作ログ、24時間以上経過した未参照写真を清掃します。失敗時は再試行します。スケジュール設定なしでは物理削除されません。
6. .env.example を .env.local にコピーし VITE_SUPABASE_URL と VITE_SUPABASE_PUBLISHABLE_KEY（sb_publishable_ で始まる公開用キー）を設定します。Google の秘密情報、管理鍵、清掃用秘密値はフロントエンドにも Git にも入れません。
7. GitHub Pages の Source に GitHub Actions を指定します。main への push でテストとビルドを行い、dist のみを公開します。公開先は https://junia2009.github.io/my_cook_book/ です。この URL を末尾の / を含めて Supabase の Site URL と Redirect URLs に登録します。写真関数の APP_ORIGIN は https://junia2009.github.io が既定です。他のオリジンを使う場合は変更してください。
8. .env.production に含めるのはブラウザに公開するプロジェクト URL と publishable key だけです。別環境ではビルド時の環境変数で上書きしてください。VITE_SHOPPING_MEMO_URL は買い物リストの送り先（家族めもの URL、末尾の / を含む）で、空ならボタンを表示しません。VITE_SHOPPING_FIREBASE_PROJECT と VITE_SHOPPING_FIREBASE_KEY（家族めもの Firebase の apiKey。公開用の値）も設定すると、家族めもを開かずに直接保存します。事前に家族めも側の Firebase で、Google ログインの「外部プロジェクトのクライアント ID」にこのアプリの OAuth クライアント ID を追加してください。Google トークンはメモリだけで保持し、家族めも用の更新トークンをログアウトまで端末に残します。保存後の相手への通知は、同じ Supabase プロジェクトに置いた家族めもの関数 push が送ります。GitHub Pages は _headers を処理しないため、ビルド時に CSP を HTML に追加します。同じドメインの他アプリとは完全に隔離できません。信頼できないアプリを同居させないでください。

## 検証と制約

- npm test は PGlite 上に認証と Storage の代替テーブルを用意し、実際の SQL を実行します。実環境でのログインとストレージ接続は別途確認します。
- ブラウザ試験はチェック用ワークフローと同じダミー設定でビルドし、`python -m http.server 5174 --bind 127.0.0.1 -d dist` で配信します。Python の Playwright と Chromium を準備して別端末で `python tests/browser.py` を実行します。通信はテスト用の応答で置き換えます。
- 公開前に別々の Google アカウントで要件書の受け入れ試験、写真アップロード、共有解除、清掃、DB と画像のバックアップ・復元、iOS と Android の実機確認を行います。ログイン状態はログアウトするまで端末（localStorage）に保持します。GitHub Pages では同じドメインの他アプリからも読めるため、信頼できるアプリだけを同居させ、共用端末では使用後にログアウトしてください。
- 設定した制限は1人30冊、1冊1,000品、写真は1時間100回の予約まで。専用バケットの使用量見積もりが800 MBに達すると所有者に表示し、900 MB手前で新規画像を止めます。無料枠の通信量やプロジェクト停止には別途注意してください。
- 直前の1版を保存します。共同編集で競合した場合は入力を控え、最新版を開き直してください。本の完全削除、所有者移譲、退会のセルフサービスは未実装です。既存のコピーは共有解除後も回収できません。
- 表紙と挿絵は SVG と CSS で描画します。写真のない料理は材料と分量を表示します。ブラウザ試験にはテスト用の写真を使用します。

## 参考

[Google と Supabase](https://supabase.com/docs/guides/auth/social-sign-in/auth-google) · [PKCE](https://supabase.com/docs/guides/auth/sessions/pkce-flow) · [Storage RLS](https://supabase.com/docs/guides/storage/security/access-control) · [料金](https://supabase.com/pricing) · [Screen Wake Lock](https://developer.mozilla.org/en-US/docs/Web/API/Screen_Wake_Lock_API)
