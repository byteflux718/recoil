/**
 * 中文先在標點後面換行，不把詞切開：每個短句包成一塊 <x-p>（樣式是 inline-block），放不下就整塊移到下一行，
 * 比一行還長的短句才在裡面斷。不能只靠 word-break: keep-all：Chromium 會在全形標點後面換行，Safari 不會，
 * 整句變成一行伸出畫面；補 <wbr> 也不夠，Safari 會先把一行塞滿，把「。」單獨擠到下一行。
 * 只給固定文字用，不處理 HTML。
 */
export const phrase = (s: string): string => s.replace(/[^，。、：；！？）]+[，。、：；！？）]*|[，。、：；！？）]+/g, '<x-p>$&</x-p>');
