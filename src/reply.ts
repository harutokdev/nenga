import { startApp } from './app.ts';
import { replyMessage } from './lib/share.ts';
import { ReplyWorld } from './scene/reply/reply-world.ts';
import { REPLY_TEXTS } from './texts.ts';

/** The answer to a New Year card: a kite that climbs above the clouds and shows a letter of thanks. */
startApp({
  texts: REPLY_TEXTS,
  createShow: (canvas) => new ReplyWorld(canvas),
  music: 'audio/reply.mp3',
  receivedTitle: 'お返しがとどいています',
  brokenLink: 'リンクが途中で切れているため、お返しをひらけませんでした',
  printed: 'お返し年賀状をありがとうございます本年もどうぞよろしくお願いいたします寿',
  spoken: ({ to, from }) => `${to ? `${to}へ。` : ''}年賀状をありがとうございます。本年もどうぞよろしくお願いいたします。${from}より`,
  message: replyMessage,
  answer: null,
});
