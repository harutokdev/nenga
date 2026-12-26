export function shareMessage(url: string, from: string): string {
  return `あけましておめでとうございます。\n${from}より、動く年賀状をお送りします。\nタップするとひらきます。\n${url}`;
}

export function replyMessage(url: string, from: string): string {
  return `年賀状をありがとうございます。\n${from}より、お返しの動くカードをお送りします。\nタップするとひらきます。\n${url}`;
}

/** Opens LINE's "send to" screen. https://developers.line.biz/en/docs/line-login/using-line-url-scheme/ */
export const lineShareUrl = (text: string): string => `https://line.me/R/share?text=${encodeURIComponent(text)}`;

export const canShare = (): boolean => typeof navigator.share === 'function';

export type ShareResult = 'shared' | 'cancelled' | 'failed';

export async function shareToApp(text: string): Promise<ShareResult> {
  try {
    await navigator.share({ text });
    return 'shared';
  } catch (error: unknown) {
    return error instanceof DOMException && error.name === 'AbortError' ? 'cancelled' : 'failed';
  }
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older in-app browsers refuse the clipboard API; a selected field still works there.
    const field = document.createElement('textarea');
    field.value = text;
    field.readOnly = true;
    field.style.cssText = 'position:fixed;top:0;opacity:0;font-size:16px';
    document.body.append(field);
    field.select();
    field.setSelectionRange(0, text.length);
    const copied = document.execCommand('copy');
    field.remove();
    return copied;
  }
}
