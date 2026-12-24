# Dashi Press — 海外向けAI記事販売ストア

日本についての実用的な英語ガイドをAIで書いて、海外の読者に売るストアです。

- **サイト**: リポジトリ直下の静的HTML(GitHub Pagesで `https://dashipress.com/` として公開)
- **自動執筆**: `scripts/generate-article.mjs`(Claude APIでガイドを1本生成)
- **カバー画像**: `scripts/render-covers.mjs`(Gumroad用のカバー 1280×720 とサムネイル 1000×1000 を `covers/` に作成)
- **ガイドのページ**: `scripts/build-pages.mjs`(ガイドごとの静的ページ `guides/<slug>/index.html`(よくある質問 FAQ と構造化データ付き)、トップページのガイド一覧、`sitemap.xml` を `data/articles.json` から作る。新しいガイドのたびと、決済リンクを設定したときに自動で実行。検索エンジンがJavaScriptなしで中身を読めるようにするため)
- **サイトマップ**: `scripts/build-sitemap.mjs`(全ガイドのページを `sitemap.xml` に載せる。`build-pages.mjs` の中でも実行)
- **IndexNow**: `scripts/indexnow.mjs`(Bingなどに新しいページを通知。新しいガイドのたびに自動で実行。手動で全ページを送る場合はActionsの「notify search engines (IndexNow)」を実行)
- **自動公開**: `.github/workflows/auto-publish.yml`(毎週日・水の23:17 JSTに実行。混み合う「ちょうどの時刻」を避けています。月・木の朝には新しいガイドができています)

## 仕組み

```
GitHub Actions(週2回)
  └─ Claudeが新しいガイドを執筆
       ├─ 無料プレビュー・目次・価格 → data/articles.json にコミット → サイトに掲載
       └─ 有料の全文(PDF + Markdown) → Actionsの「Artifacts」に保存(公開リポジトリには入れない)
あなた
  └─ 全文を決済サービスに商品として登録 → 決済リンクを記事に設定 → 販売開始
```

決済リンクがまだない記事は「Coming soon」と表示されます。

## 最初にやること

1. **決済サービスを選ぶ**: Gumroad か Lemon Squeezy がおすすめです。どちらも販売者の代わりに海外の消費税やVATを処理してくれます(Merchant of Record)。商品を売ると購入者に自動でファイルが届きます。
2. **APIキーを登録する**: GitHubリポジトリの Settings → Secrets and variables → Actions で `ANTHROPIC_API_KEY` を追加します。
3. **設定を編集する**: `config.js` に連絡先メールアドレス(`contactEmail`)を書きます。ストア全体で1つの決済ページを使うなら `defaultCheckoutUrl` も設定します。
4. **試しに1本生成する**: GitHubの Actions タブ →「Dashi Press — auto-publish a new guide」→ Run workflow。

## 新しい記事が出たら(1本あたり数分)

1. Actionsの実行結果から `guide-<slug>` のArtifactをダウンロードし、**内容を読んで事実を確認します**(下の注意点を参照)。
2. 決済サービスで商品を作り、PDFを添付します。価格は記事のJSONに合わせます。
3. 決済リンクを記事に設定します:
   ```bash
   cd scripts && node set-checkout.mjs <slug> https://xxxx.gumroad.com/l/yyyy   # ガイドのページも作り直します
   cd .. && git add data/articles.json guides index.html sitemap.xml
   git commit -m "Store: checkout link for <slug>" && git push
   ```




## リスニング練習の音声

台本は `data/listen/scenes.json` にあります。台本を直したら、GitHub の Actions で「Dashi Press — make listening audio」を開き、Run workflow を押します。変わった行だけ Google Cloud Text-to-Speech(Chirp 3 HD)で音声にして、プルリクエストを出します。練習ページで聞いて問題なければマージしてください。

当てるモード(「同じ言葉、違う意味」クイズ)の台本は `data/listen/quiz.json` にあります。公開リポジトリなので、無料にする言葉(`"free": true`)の台本だけを入れています。同じワークフローで、クイズの音声もいっしょに作られます(クイズだけなら scene 欄に `same-word-different-meaning`)。

- 最初に一度だけ: Google Cloud で Text-to-Speech API を有効にし、Text-to-Speech だけに制限した APIキーを作って、Settings › Secrets and variables › Actions に `GOOGLE_TTS_API_KEY` として登録します。
- 声と速さは `scenes.json` の `"audio"` で変えられます(なければ男性 Charon、女性 Aoede)。Google が読み間違える行は、その行に `"say": "かなの読み"` を足すと、そちらで読ませます。
- 台本を直したのに音声がまだ古いときは、ページは自動で端末の読み上げに戻ります。
- 有料の場面の音声はここでは作りません(このリポジトリは公開されているため)。
- 送る文字数の確認だけなら `node scripts/make-audio.mjs --dry-run`(キー不要)。無料3場面の丁寧版と普段版で約1,000文字です。

## ローカルで動かす

```bash
cd scripts && npm install
ANTHROPIC_API_KEY=... node generate-article.mjs --category "Business"   # 書き込みなしで試すなら --dry-run
node render-pdf.mjs out/<slug>.md   # PDF化(Chromiumと日本語フォントが必要)
cd .. && python3 -m http.server 8000   # → http://localhost:8000/
```

カテゴリーと価格帯は `scripts/niches.json` で変更できます。カテゴリーを指定しない場合は、記事が一番少ないカテゴリーが選ばれます。

## 費用の目安

使用モデルは Claude Opus 5.5($4 / $20 per 1M tokens)です。3,000〜4,000語のガイド1本で、出力と思考を合わせておおむね数万トークンになるため、**1本あたり約$0.5〜$1.5**の見込みです。実際の使用量は実行ログの `Usage` に表示されます。拒否された依頼は、Anthropic推奨の代替モデルでサーバー側が自動的に再試行します(`fallbacks: "default"`)。

## 注意点(事業として運営する場合)

- **AI生成であることを明示しています**: サイトのフッター、記事ページ、利用規約に記載しています。決済サービスの規約でもAI生成コンテンツの表示が求められることがあります。
- **事実確認**: ビザ・税金・料金などの情報は誤りがあると返金やクレームにつながります。プロンプトでは変わりやすい数値を断定しないよう指示していますが、**公開前に人が読む運用を強くおすすめします**。完全に自動で公開したくない場合は、ワークフローの `schedule` を削除して手動実行だけにしてください。
- **GitHubの予約実行は数時間遅れたり、まれに飛ばされたりします**。月・木の夜になっても新しい実行がない場合は、Actionsタブでワークフローを開き「Run workflow」で手動実行してください。
- **返金ポリシー(14日)と特定商取引法の表記**は `legal.html` と `article.html` に書かれています。実際の運用に合わせて書き換えてください。日本から販売する場合は、特定商取引法に基づく表記(請求があれば開示する形式も可)が必要です。
- **法人化について**: このコードで会社そのものを設立することはできません。最初は個人事業(開業届)で始めて、売上が増えたら法人化を検討する流れが一般的です。具体的な手続きは税理士などの専門家に相談してください。
