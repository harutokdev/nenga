/** What the two pages say. `index.html` is the template of both: vite.config.ts fills in the {{marks}}. */
export interface Texts {
  edition: 'card' | 'reply';
  /** Program of the page. */
  script: string;
  /** File name of the page itself; the site's front page has none. */
  page: string;
  /** Shown by LINE and other messengers under the link. */
  siteName: string;
  linkTitle: string;
  linkText: string;
  linkPicture: string;
  /** Until the picture has told the browser its real colour. */
  sky: string;
  loading: string;
  write: string;
  make: string;
  made: string;
  /** On the finished card: on to somebody else. */
  another: string;
  open: string;
  /** Lines of the greeting for phones that cannot draw the card. */
  greeting: string;
  wish: string;
  noScript: string;
}

export const CARD_TEXTS: Texts = {
  edition: 'card',
  script: '/src/main.ts',
  page: '',
  siteName: '動く年賀状',
  linkTitle: 'あけましておめでとうございます',
  linkText: 'タップすると、動く年賀状がひらきます。',
  linkPicture: 'ogp.jpg',
  sky: '#101a4d',
  loading: '年賀状をご用意しています',
  write: '年賀状をおくる',
  make: '年賀状をつくる',
  made: '年賀状ができました',
  another: 'ほかの人にも送る',
  open: 'タップしてひらく',
  greeting: 'あけまして<br />おめでとう<br />ございます',
  wish: '本年もどうぞ<br />よろしくお願いいたします',
  noScript: 'この年賀状を見るには、ブラウザの設定でJavaScriptを有効にしてください。',
};

export const REPLY_TEXTS: Texts = {
  edition: 'reply',
  script: '/src/reply.ts',
  page: 'reply.html',
  siteName: '動く年賀状のお返し',
  linkTitle: '年賀状のお返しがとどいています',
  linkText: 'タップすると、凧が空へあがり、お礼の手紙になります。',
  linkPicture: 'ogp-reply.jpg',
  sky: '#4b9bdb',
  loading: 'お返しをご用意しています',
  write: 'お返しをおくる',
  make: 'お返しをつくる',
  made: 'お返しができました',
  another: 'ほかの人に年賀状を送る',
  open: 'タップしてひらく',
  greeting: '年賀状を<br />ありがとう<br />ございます',
  wish: '本年もどうぞ<br />よろしくお願いいたします',
  noScript: 'このお返しを見るには、ブラウザの設定でJavaScriptを有効にしてください。',
};
