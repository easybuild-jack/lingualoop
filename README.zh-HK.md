<div align="center">

<img src="./public/logo111.png" alt="LinguaLoop Logo" width="72" height="72" />

# LinguaLoop（林瓜魯普）

**從第一個音標，到第一場 English 對話。**

*一款原始碼公開、高度靈活的私人英語學習助手 —— 既支援本地離線，亦支援跨裝置同步與家庭共享；個人非商業使用免費。*

[English](./README.md) · [简体中文](./README.zh-CN.md) · 繁體中文（香港） · [繁體中文（台灣）](./README.zh-TW.md) · [日本語](./README.ja.md)

[![Next.js](https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![React](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)](https://react.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![Supabase](https://img.shields.io/badge/Supabase-Optional-3ECF8E?logo=supabase&logoColor=white)](https://supabase.com/)
[![GitHub Stars](https://img.shields.io/github/stars/easybuild-jack/lingualoop?style=flat&color=f59e0b)](https://github.com/easybuild-jack/lingualoop/stargazers)

[網上體驗](https://www.lingualoop.com.cn) · [項目說明文檔](./docs/architecture.md) · [開發文檔](./docs/development.md) · [SEO 說明](./docs/seo.md)

</div>

---

## ✨ 為什麼做 LinguaLoop？

學英語最怕「割裂」——背生字用一個 App、練聽力換一個網站、查語法翻筆記、練口語又無從入手，學完即忘、開不了口。

**LinguaLoop（林瓜魯普）** 將音、詞、法、聽、讀、寫、說七個環節連成一條真正的**學習閉環**：

> **打基礎 → 大量輸入 → 主動輸出** —— 讓每一個學過的單詞、練過的句型，最終都能**聽得懂、說得出、讀得順、寫得對**。

| 5 項技能 | 12 個學習模塊 | 1 萬+ 基礎離線詞條 | 原始碼公開 |
| :---: | :---: | :---: | :---: |
| 聽 · 說 · 讀 · 寫 · 譯 | 環環相扣的學習閉環 | 基礎詞庫 + 自由自訂匯入 | 個人免費 · 自行部署 |

---

## 🚀 網上體驗

- **官方體驗站**：[https://www.lingualoop.com.cn](https://www.lingualoop.com.cn)
- **免註冊即用**：打開網頁即可開始學習（支援 PWA 一鍵安裝至桌面，無廣告、無套路）。

---

## 🗺️ 一套系統，配齊學英語的全部環節（12 大模塊）

| 階段 | 包含模塊與核心體驗 |
| --- | --- |
| **1. 打基礎 · 發音與詞彙** | **音標學習**（48 個國際音標 + 42 個拼讀組合，點一下就能聽）· **音標練習**（內置 IPA 鍵盤實戰）· **單詞學習**（音節拆分 + 詞根構詞鍵盤跟打）· **詞根詞綴**（同源詞族圖譜串聯，學一個通一串） |
| **2. 鞏固與工具** | **生錯詞本**（**「三連對」靶向清零機制**，拒絕虛假記憶）· **單詞查詢**（1 萬+ 基礎離線詞條秒查 + AI 分段補全）· **詞庫管理**（主打個人化「想學什麼你自己定」：內置基礎詞 / 四六級 / 考研 / 核心 4000 / IT 5 本基礎詞庫，未來持續擴展商務、外貿等方向，支援 CSV/TXT/JSON 自由匯入） |
| **3. 輸入 · 聽與讀** | **聽力廣場**（短語 / 場景對話 / 英語電台，變速播放 + 雙語字幕，一鍵跳轉翻譯精練）· **雙語閱讀**（**音標 / 原文 / 譯文三行對照**，點詞即查即讀）· **基礎語法**（詞性、16 時態矩陣、句子成分推導可視化圖解） |
| **4. 輸出 · 寫與說** | **單詞默寫**（聽音盲打默寫，錯詞自動歸集重考）· **句子翻譯**（核心詞熱身 → 整句盲打 → 逐詞語法成分拆解）· **AI 口語陪練**（日常閒聊 / 出國旅行 / 職場 interview / 雅思口語真實場景角色扮演，即時糾音與語法反饋） |

---

## 🔥 令人上癮的細節打磨

- 🎯 **「三連對」才算真的會**：拼錯或偷看提示自動進錯詞本，必須**連續 3 次盲打全對**才清零，徹底告別「睇落眼熟以為識」。
- 🎹 **13 款真實採樣機械鍵盤軸體**：Cherry 青軸/茶軸、Topre 靜電容、羊駝軸、奶油軸、IBM 屈伸彈簧……真實按鍵聲 + 通關音效，讓背單詞與默寫像玩機械鍵盤一樣解壓上癮。
- 🎨 **7 套護眼主題一鍵換膚**：深色沉靜專注，淺色紙墨溫潤，全站 CSS 變量即時切換，長時間學習不累眼。
- 🗣️ **閉環的最後一環：AI 口語陪練**：隨時扮演咖啡店員、外企面試官、雅思考官陪你開口練，即時糾錯並將生詞沉澱回你的專屬詞庫。

---

## 🌐 高度靈活的私人學習系統

| 能力 | 使用體驗 |
| --- | --- |
| 📴 **離線可用** | 內置 1 萬+ 基礎離線詞條與 5 本基礎詞庫（2.4 萬+ 詞目）本地加載，更支援匯入你的專屬詞表，PWA 安裝至桌面斷網亦能學。 |
| 🔄 **跨裝置同步** | 按需接入自有 Supabase 雲數據庫，詞庫、生錯詞本與學習進度在多端自由同步。 |
| 👥 **團隊 / 家庭共享** | 自建系統賬號嚴格隔離個人進度，可將詞庫、句庫、文章與聽力資料設為**團隊共享**，大家一起學、一起維護。 |
| ✨ **高度個性化（BYOK）** | 自由匯入專屬學習內容、自訂外觀皮膚與快捷鍵；自填 AI 大模型與語音 Key（服務端無狀態轉發，永不落盤），打造真正屬於自己的私人學習系統。 |

---

## 🛠 技術棧

| 類別 | 技術方案 |
| --- | --- |
| 核心框架 | Next.js 16 (App Router) · React 19 · TypeScript 5 |
| 樣式與動效 | Tailwind CSS 4 · Framer Motion · Lucide React |
| 狀態與本地儲存 | Zustand 5 · Dexie.js 4 (IndexedDB) · PWA |
| 雲端同步（可選） | Supabase (`@supabase/supabase-js`) · PostgreSQL RPC |
| 音頻與語音 | Howler.js · Web Speech Synthesis API · 豆包 / 千問 TTS & ASR |

---

## 📦 快速開始

### 環境要求

- **Node.js** `>= 20`
- **npm** `>= 10`

### 本地運行

```bash
# 1. 複製倉庫
git clone https://github.com/easybuild-jack/lingualoop.git
cd lingualoop

# 2. 安裝依賴
npm install

# 3. 啟動開發服務器（無需任何後端或環境變量）
npm run dev
```

啟動後在瀏覽器瀏覽 `http://localhost:3000` 即可開始學習。

### 常用指令

```bash
npm run dev       # 啟動本地開發服務器
npm run build     # 構建生產版本
npm run start     # 啟動生產服務
npm run lint      # ESLint 代碼規範檢查
```

### 可選功能配置

| 功能 | 配置方式 |
| --- | --- |
| **AI 查詞 / AI 助教 / 口語陪練** | 啟動後進入右上角「偏好設定 → AI 模型 / 語音設定」填入自己的 API Key（僅存本機瀏覽器） |
| **跨裝置與團隊共享（Supabase）** | 在自己的 Supabase SQL Editor 中執行 [`supabase/schema.sql`](./supabase/schema.sql)，再於「偏好設定 → 數據同步」填入 Project URL 與 Anon Key |
| **自部署規範域名（SEO）** | 構建前設定環境變量 `NEXT_PUBLIC_SITE_URL=https://your-domain.com`（可選） |

---

## 📚 相關文檔

- 📖 **[項目說明文檔](./docs/architecture.md)**：項目定位、功能版圖、技術棧、總體架構圖與核心技術路線
- 🛠 **[開發文檔](./docs/development.md)**：面向開發者與 AI 助手的參考手冊（架構紅線、核心業務流程、編碼規範與驗證清單）
- 🔍 **[SEO 說明](./docs/seo.md)**：品牌規範、路由元數據清單與搜索引擎提交流程
- 🎬 **[官方示例接入說明](./docs/official-samples.md)**：聽力影片與翻譯句庫聯動機制及校驗方法

---

## 🤝 反饋與交流

歡迎在[許可證](#-許可證)容許的範圍內 **Fork** 本項目並自行部署，打造屬於個人或家庭的英語學習系統。如在使用過程中遇到問題、發現 Bug 或有功能建議，歡迎前往 [Issues](https://github.com/easybuild-jack/lingualoop/issues) 反饋交流。

---

## 📄 許可證

LinguaLoop 是**原始碼公開（source-available）項目，並非 OSI 定義的開源項目**。原始碼依據 [PolyForm Noncommercial License 1.0.0](./LICENSE)（SPDX：`PolyForm-Noncommercial-1.0.0`）公開發佈。

- ✅ **容許**：個人學習，以及個人或家庭在無商業目的下自行部署使用。
- 💼 **須事先取得作者書面授權**：公司使用、商業培訓機構使用、用於收費產品或服務、轉售，或將 LinguaLoop 作為託管服務 / 收費服務對外提供。
- 📜 完整條款以 [LICENSE](./LICENSE) 檔案為準；本摘要如與 LICENSE 不一致，以 LICENSE 為準。
- 🏷️ **必須保留聲明**：分發本軟件（或其任何部分）時，必須完整保留 [LICENSE](./LICENSE) 條款及 [NOTICE](./NOTICE) 中的 `Required Notice:` 聲明。
- 📮 **商業授權**：請在 [Issues](https://github.com/easybuild-jack/lingualoop/issues) 中建立標題為「Commercial License Inquiry（商業授權查詢）」的 Issue 聯絡作者。

---

## ☕ 贊賞支持

如果 **LinguaLoop（林瓜魯普）** 對你的英語學習或項目開發有幫助，歡迎請作者飲杯咖啡！

<table>
  <tr>
    <td align="center">
      <img src="./docs/assets/wechat-pay.jpg" alt="微信支付" height="240" />
      <br />
      <sub><b>微信支付</b></sub>
    </td>
    <td align="center">
      <img src="./docs/assets/fps-pay.jpg" alt="轉數快 FPS" height="240" />
      <br />
      <sub><b>轉數快 FPS（ZA Bank · ID: 129613600）</b></sub>
    </td>
  </tr>
</table>

---

## ⭐ Star History

如果這個項目對你有幫助，歡迎點一個 **Star** 支持一下！

[![Star History Chart](https://api.star-history.com/svg?repos=easybuild-jack/lingualoop&type=Date)](https://star-history.com/#easybuild-jack/lingualoop&Date)
