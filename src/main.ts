import { startApp } from './app.ts';
import { shareMessage } from './lib/share.ts';
import { World } from './scene/world.ts';
import { CARD_TEXTS, REPLY_TEXTS } from './texts.ts';

/** The New Year card. */
startApp({
  texts: CARD_TEXTS,
  createShow: (canvas) => new World(canvas),
  music: 'audio/nenga.mp3',
  receivedTitle: '年賀状がとどいています',
  brokenLink: 'リンクが途中で切れているため、年賀状をひらけませんでした',
  printed: '謹賀新年あけましておめでとうございます本年もどうぞよろしくお願いいたします未',
  spoken: ({ to, from }) => `${to ? `${to}へ。` : ''}あけましておめでとうございます。本年もどうぞよろしくお願いいたします。${from}より`,
  message: shareMessage,
  answer: REPLY_TEXTS,
});
