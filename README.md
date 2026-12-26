# 動く年賀状

名前を書くだけで、3Dで動く年賀状をリンクで送れるWebページです。2027年（未年）の年賀状です。

![水引で結んだ朱色の年賀状](public/ogp.jpg)

## 使いかた

**送る人**

1. お相手のお名前と、あなたのお名前を書いて「年賀状をつくる」を押します。
2. 「LINEで送る」を押して、送る相手を選びます。メールなどで送るときは「リンクをコピー」を使います。

**受け取る人**

リンクをひらいて、年賀状をタップします。水引がほどけて飛び出す絵本のようにひらき、日の出と羊のあとに、お名前入りの挨拶が筆で書かれます（約15秒、音楽つき）。

**お返し**

年賀状を見おわって「お返しを送る」を押すと、お返し専用のカードができます。お名前は入れかわった状態で入っているので、たいていは確かめて送るだけです。届いたお返しをタップすると、お名前入りの凧が羊といっしょに雲の上まであがり、くるりと裏返ってお礼の言葉が筆で書かれます（約10秒、音楽つき）。

## しくみ

- サーバーもデータベースもありません。お名前はリンクの `#` より後ろにだけ入ります。この部分はブラウザがサーバーに送らないので、お名前がこのサイト側に残ることはありません。
- アクセス解析や広告、外部サービスの読み込みはありません。
- お返しの音楽は、手紙が書きあがる瞬間に最後の和音が鳴るように作っています。そのあとも凧や雲は風に揺れつづけます。
- 絵はすべて [Three.js](https://threejs.org/) でその場で描いています。画像や3Dモデルのファイルは使っていません。
- 端末が遅いときは、自動で細かさを下げてなめらかさを保ちます。3Dが使えない端末では、文字だけの年賀状を表示します。

## 開発

Node.js 24 以上と Google Chrome を使います。

```sh
npm install
npm run dev            # http://localhost:5178
npm test               # 名前・リンク・画質調整などの単体テスト
npm run test:e2e       # 実際の画面操作のテスト（Chrome）
npm run build
npm run publish:pages  # ビルドして GitHub Pages（gh-pages ブランチ）に公開
```

| 場所 | 内容 |
| --- | --- |
| `src/app.ts` | 画面の流れ（書く → できた → 届いた → ひらく）。年賀状とお返しで共通 |
| `src/main.ts`、`src/reply.ts` | 年賀状とお返し、それぞれの内容 |
| `src/texts.ts` | 2つのページの文言。`index.html` が共通のひな形 |
| `src/scene/` | 3Dの年賀状。`cues.ts` が全場面の時刻表 |
| `src/scene/reply/` | 3Dのお返し。時刻表は同じく `cues.ts` |
| `src/lib/` | リンク、名前、共有、音、画質の処理 |
| `tools/build_audio.py`、`tools/build_reply_audio.py` | 年賀状とお返しの音楽を合成する（numpy、scipy、ffmpeg）。`cues.ts` の時刻を変えたら作り直す。楽器は `instruments.py` |
| `tools/build_fonts.py` | 筆文字フォントを必要な字だけ読めるように分ける（fonttools） |
| `tools/build_pictures.ts` | リンクに表示される画像とアイコンを書き出す（`npm run dev` を動かしながら `npm run pictures`） |

別のアドレスで公開するときは `.env.production` の `VITE_SITE_URL` を書きかえてください。翌年以降に使うときは、羊（`src/scene/sheep.ts`）と印の「未」（`src/scene/world.ts`）が2027年の干支です。

## 素材

- 書体: [Yuji Syuku](https://github.com/Kinutafontfactory/Yuji)（SIL Open Font License 1.1、`public/fonts/yuji/OFL.txt`）
- 旋律: 唱歌「一月一日」（上真行 作曲、1893年、著作権保護期間満了）。演奏はプログラムで合成したものです。
- [Three.js](https://github.com/mrdoob/three.js)（MIT License）
