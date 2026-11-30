# 📤 Media-to-Telegram

سایتێکی سادە کە لینکی وێبسایتێک وەردەگرێت، **وێنە + ڤیدیۆ + دەنگ**ەکانی دادەگرێت و **ڕاستەوخۆ دەیاننێرێتە تێلێگرام** (بۆت + چات).

## ئەوەی دەکات

- ✅ لینکی پەڕەیەک دەخوێنێتەوە
- ✅ هەموو وێنە، ڤیدیۆ و دەنگی تێدا دەدۆزێتەوە (لەوانە `srcset`, `og:image`, `poster`, `source`, `background-image`, لینکە میدیاییەکان...)
- ✅ دادەگری و ڕاستەوخۆ بۆ Telegram دەنێرێت
- ✅ پێشکەوتن و ئەنجامی هەر فایلێک نیشان دەدات
- ✅ دەتوانرێت لەسەر سێرڤەر دیپلۆی بکرێت

## ١. بەدەستهێنانی Token و Chat ID

1. لە Telegram دا بچۆ بۆ [@BotFather](https://t.me/BotFather) و `/newbot` بنووسە.
2. **Token**ـەکە کۆپی بکە.
3. بۆتەکەت بکەوە بۆ ناو کەناڵ/گروپەکەت یان پیامی بدە.
4. بۆ دۆزینەوەی **Chat ID**، لە browser دا ئەم لینکە بکەوە (tokenـەکەت بخەرە شوێنی `TOKEN`):
   `https://api.telegram.org/botTOKEN/getUpdates`
   لە وەڵامدا `chat":{"id":...}` دەبینی. بۆ کەناڵەکان دەتوانیت `@username`ـی کەناڵەکە بەکار بهێنیت.

## ٢. کارپێکردنی ناوخۆیی (local)

```bash
cd media-to-telegram
npm install
cp .env.example .env    # Windows: copy .env.example .env
# .env بکەرەوە و BOT_TOKEN و CHAT_ID بگۆڕە
npm start
```

ئینجا بڕۆ بۆ `http://localhost:3000`.

## ٣. دیپلۆی بۆ سێرڤەر

### Render / Railway / بەرزکردنەوەی وێبی (پلانی سادە)

1. پرۆژەکە push بکە بۆ GitHub.
2. لە Render یان Railway خزمەتگوزارییەکی **Web Service**ی نوێ دروست بکە.
3. Build Command: `npm install` — Start Command: `npm start`.
4. Environment variables زێدە بکە: `BOT_TOKEN`, `CHAT_ID` (و ئەگەر دەتەوێت `PORT`).
5. Deploy بکە.

### VPS / Docker

```bash
docker build -t media-to-telegram .
docker run -d -p 3000:3000 \
  -e BOT_TOKEN="123456:ABC..." \
  -e CHAT_ID="@your_channel" \
  media-to-telegram
```

## ڕێکخستنەکان (Environment)

| ناو | خۆکار | شرۆڤە |
| --- | --- | --- |
| `BOT_TOKEN` | — | Tokenê بوت (پێویست) |
| `CHAT_ID` | — | Chat ID (پێویست) |
| `AUTH_KEY` | — | Kilîla پاراستنێ (سادەتر؛ بۆ دیپلۆی گشتی پێشنیار دەکرێت) |
| `LOGIN_USER` | — | ناوی بەکارهێنەر بۆ تێکەوتن (توندتر) |
| `LOGIN_PASS` | — | شێفرە بۆ تێکەوتن (توندتر) |
| `PORT` | `3000` | Porta serverê |
| `MAX_FILE_MB` | `50` | سنووری قەبارەی هەر فایلێک (Telegram 50MB) |
| `MAX_FILES` | `100` | زۆرترین ژمارەی میدیا بۆ هەر لینکێک |

> 💡 دەتوانیت Token و Chat ID لە ناو UI دا جیا بنووسیت — ئەوان لە `.env` پێشترن.

## سنوورەکان

- Telegram بۆ **وێنە** سنووری 10MB هەیە (زیاتر وەک فایل دەنێردرێت)، بۆ **ڤیدیۆ/دەنگ** 50MB.
- فایلەکانی لە `MAX_FILE_MB` گەورەتر بە "زێدە گەورە" دەنیشانن.

## تێبینی ئەمنی

- ئەم ئەپە URLـی خۆبەخشانە دەخوێنێتەوە. ئەگەر بە شێوەی گشتی (public) دیپلۆی دەکەیت، پاراستنێ دابنێ:
  - **توندتر (پێشنیار)**: `LOGIN_USER` و `LOGIN_PASS` دابنێ — ئینجا site tenê بە ناسنامە + شێفرە دەکرێتەوە.
  - **سادەتر**: `AUTH_KEY` دابنێ — کلیلیک پێویستە.
