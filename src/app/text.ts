/**
 * 中文只在標點後面換行，不把詞切開（搭配樣式的 word-break: keep-all）。
 * Chromium 的 keep-all 會在全形標點後面換行，Safari 不會，整句變成一行伸出畫面；
 * 所以自己在標點後面放 <wbr>，兩種瀏覽器才會一樣。只給固定文字用，不處理 HTML。
 */
export const phrase = (s: string): string => s.replace(/[，。、：；！？）]+(?=.)/g, '$&<wbr>');
