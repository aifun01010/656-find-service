# 搵服務 Find Service

輸入屋苑、樓宇、醫院或院舍，查找資助安老服務該聯絡的單位。屋苑和樓宇會當居家，醫院會當醫務社工，院舍會當綜合家庭服務中心。這是非官方查詢工具，不是社會福利署、醫院管理局或任何資助機構的官方網站。

網站總稱是搵資源，有四頁：搵服務（`/`）、搵輔助工具（`/tools`）、搵牙科服務（`/dental`）和搵社區券服務（`/voucher`）。

Live 網站在 <https://find-service-wod.pages.dev>。`find-service.pages.dev` 已被佔用，所以 Live 使用 `find-service-wod.pages.dev`。建置輸出仍是網站根路徑 `/`，不用另設 Vite `base`。

## 點樣用

1. 選擇「統一評估申請對口」或「家居支援服務」。
2. 輸入屋苑、大廈、醫院或院舍。地區可以選填。
3. 系統按地名自動對口。如果分錯或不確定，結果頁可以改。
4. 查看單位名稱、地址、電話、對上原因、來源連結，以及地圖。

名冊對不上這個地名時，會用預先座標或 OpenStreetMap Nominatim 補查地區。那種補查結果會標明 **唔喺本站名冊**。如果只是按你選的地區，從本站已收錄的單位列出來，就保持本站樣式，並寫「先按地區列出」。沒有即時爬社署網頁；公開名單的連結會一併列出。

可以試沙田瀝源邨、威爾斯親王醫院，以及名冊上的院舍。

## 對口規則

| 輸入 | 聯絡單位 |
| --- | --- |
| 屋苑、樓宇、地區 | 長者地區中心／長者鄰舍中心 |
| 醫院 | 醫務社工 |
| 院舍 | 綜合家庭服務中心 |

家居支援服務是另一個查找：按地區及服務範圍，對上家居照顧及支援服務隊。院舍不會自動改查家居支援。

系統用已收錄名冊的屋邨、大廈和醫院名稱做文字對上。它不會判斷街號單雙數。結果只供參考，申請前請向單位或對照來源文件確認。

## 本地運行

```bash
npm install
npm run dev
```

開發伺服器預設在 <http://127.0.0.1:43123>。

```bash
npm test
npm run build
```

`npm run build` 產出 `dist/`，路徑是網站根目錄。不需要 API 金鑰或登入。

## 資料從哪裡來

已整理進 `src/data/directory.json` 的內容，來自社會福利署公開名單（下載並轉成 JSON，不是網站即時抓取）：

- [社區支援服務：長者地區中心及長者鄰舍中心](https://www.swd.gov.hk/tc/pubsvc/elderly/elderly_info/susa/su_csse/)
- [醫務社會服務單位](https://www.swd.gov.hk/tc/pubsvc/medical/cat_medical/medicalsoc/)
- [綜合家庭服務中心服務地域範圍](https://www.swd.gov.hk/tc/pubsvc/family/cat_family/ifs/ifscbydistrict/index.html)及[地址名單](https://www.swd.gov.hk/storage/asset/section/260/tc/IFSC_ISC_address_list_tc_Feb_2026.pdf)
- [社區照顧服務／家居支援服務範圍](https://www.swd.gov.hk/tc/pubsvc/elderly/elderly_info/susa/su_ccse/)
- 院舍例子來自[提供資助宿位的安老院舍名單](https://www.swd.gov.hk/storage/asset/section/177/List%20of%20RCHE/4_%20List%20of%20RCHEs%20Providing%20Subsidised%20Places%20for%20the%20Elderly_Q(30_9_2026)_ENG%26TC.xlsx)

長者地區中心、長者鄰舍中心、醫務社工單位、綜合家庭服務中心和家居支援服務隊，收錄社會福利署公開名冊的全港名單。這仍不是逐座樓宇或逐個街號的法律分界，部分單位可能未有地圖座標。

更新資料（需要 Python、`xlrd`、`openpyxl`、`python-docx`、`pymupdf`、`pdftotext`）：

```bash
python3 scripts/build_directory.py --geocode
```

這次重建會把當時的香港時間寫入 `directory.json` 的 `rebuiltAt`。頁面上的「最後重建」用這個時間，不用來源巡查的 HTTP `Last-Modified`。

`--geocode` 會用 Nominatim（失敗時才用 Photon）為尚未有座標的單位補座標，並遵守大約每秒一次的查詢節奏。已核對過的座標會保留。瀏覽器查詢時先用這些預先座標；只有沒有預先座標、或名冊對不上的地名，才會由瀏覽器把地名送到 OpenStreetMap Nominatim。那個請求不會經過本網站的伺服器。定位失敗時，結果仍列出地址，並標明「未有地圖座標」。瀏覽器不能自訂 User-Agent。

地圖圖磚來自 OpenStreetMap。

## 平日來源巡查

`scripts/check_sources.py` 會下載社署四個公開頁面，核對上面的 PDF／Excel／Word 連結是否仍與 `scripts/source-manifest.json` 一致。連結沒變、但同一個網址後面的檔案被換走時，腳本會對每個檔發 HTTP HEAD（HEAD 失敗才改為只讀標頭的 GET），比較 `Last-Modified`、`ETag` 和 `Content-Length`。回應完全沒有這些標頭就跳過，不會每晚誤報；上次有標頭、今次全部消失則算異常。它只出報告，不會下載檔案內容、不會改名冊，也不會部署。

```bash
python3 scripts/check_sources.py
python3 -m unittest discover -s scripts -p 'test_*.py'
```

有新增、消失，或同一網址的標頭有變時，程式以狀態碼 1 結束，方便外面的排程發告警。確認新檔可用之後，先更新清單（連同標頭基準）再重建資料：

```bash
python3 scripts/check_sources.py --write-manifest
python3 scripts/build_directory.py --geocode
```

現時每個平日黃昏約 21:00（香港時間）的輕量巡查，會跑社署名冊的 `scripts/check_sources.py`，官方搵輔助工具來源的 `scripts/check_mobility_sources.py`，以及搵社區券服務的 `scripts/check_voucher_sources.py`，在這個儲存庫以外運行。週末不包括。社署那一項的做法與上面相同，包括對檔案發 HTTP HEAD，用 `Last-Modified`、`ETag` 和 `Content-Length` 偵測同一個網址後面的檔案有冇被換走。負責人如有需要，可自行再排檢查。這個儲存庫沒有代為建立雲端排程。

`scripts/check_mobility_sources.py` 只核對 `src/data/mobility.json` 的 `sources[]`，基準寫在 `scripts/mobility-source-manifest.json`，不會改寫 `scripts/source-manifest.json`。讀標頭的做法與社署巡查相同：HTTP HEAD，失敗才改為只讀標頭的 GET，User-Agent 是 `find-service/0.1`。uLifestyle 參考攻略不在這份清單。

三份檢查有變動時都只通知負責人，不會自動重建名冊，也不會自動更改 Live。`scripts/check_mobility_sources.py` 有變動時，提示考慮更新 `src/data/mobility.json`，不會自己改那份目錄。算有變動的情況：官方網址有增刪、收費或清單 PDF 換成新路徑、Content-Length 有變、Last-Modified 相差 60 秒或以上（即使 Content-Length 不變）、原本有可用標頭而今次變成 404 或讀取失敗，或標頭消失。基準已經記下某個網址讀不到，之後仍然讀不到，不算新的變動。Last-Modified 只差少於 60 秒而 Content-Length 不變，以及沒有可比較標頭的 HTML，也不算有變動。

`scripts/check_voucher_sources.py` 是另一份獨立檢查，基準在 `scripts/voucher-source-manifest.json`，只核對搵社區券服務的社署 hub 同 18 區 PDF。它同社署名冊、搵輔助工具這兩份檢查分開，也不會改寫那兩份基準清單。同一個平日黃昏約 21:00 的輕量巡查，現時也會跑這份腳本，仍是另一份獨立檢查。有變動時只通知負責人，不會自動更新 `src/data/voucher.json` 或 Live。做法見下面「搵社區券服務」。

## 搵輔助工具

路徑是 `/tools`。這一頁的資料在 `src/data/mobility.json`，與 `directory.json` 分開，不併入安老服務名冊。

答完六條短問題後，可以比較手推輪椅、電動輪椅、高背輪椅、助行架、沐浴椅、移位機和復康床的借用選擇，最多剔選三項。頁面列出官方來源連結。複製出來的 WhatsApp 文字只用書面中文。

## 搵牙科服務

路徑是 `/dental`。這一頁的資料在 `src/data/dental.json` 和 `src/data/dental-clinics.json`，與 `directory.json`、`mobility.json` 分開，也不併入安老服務的查找或地圖。

收費、資格、配額及共付額只寫官方或主辦機構頁面有載的內容，並在資料裡記下核對日期。地圖上的診所分三類：衞生署社區牙科支援計劃服務點、衞生署牙科街症診所，以及九龍樂善堂在大角咀開辦的賽馬會健腔護齒計劃（只有一間，不是全港網絡）。座標預先用 Nominatim 查核，失敗才用 Photon。

答完年齡、現有資助或減免，以及治療類別後，最多可剔選三項計劃並排比較。

地圖不再另設「地圖上顯示哪些診所」。地圖上的診所類別跟隨已剔選作比較的計劃；一項都未剔選時，上述三類診所都會留在地圖上。長者醫療券和綜援牙科治療費用津貼在本頁沒有官方診所名單，不會另造標記。

查找地點之後，最近的診所（最多 8 間）由近至遠編成 1 至 n，地圖標記、結果卡片和標記列表用同一組號碼。橙色地點標記是「你」，沒有名單編號。

WhatsApp 文字可以剔選要包含的診所，號碼與地圖及名單相同，預設包含目前名單上的全部診所。「附上診所地址」和「不附上診所地址」只作用於已剔選的診所。若比較時已剔選賽馬會健腔護齒計劃，而大角咀那一間不在最近 8 間之內，它仍可出現在 WhatsApp 的診所選擇，但沒有地圖編號。

## 搵社區券服務

路徑是 `/voucher`。這一頁的資料在 `src/data/voucher.json`，與 `directory.json`、`mobility.json` 和牙科資料分開，也不併入安老服務名冊。

資料來自社會福利署「長者社區照顧服務券計劃」認可服務單位名單。名單頁修訂日期是 2026-12-10，18 區各一份 PDF。本頁核對日期是 2026-12-11，共 2043 項。區名單表示單位服務該區，地址不一定在該區。同一單位可以出現在多於一個區。

名額是服務名額，不是即時空缺。來源名額格留空表示沒有提供該類服務，不是 0。可以按 18 區或全部地區，以及「全部」、「中心為本」、「家居為本」篩選。選了中心為本，只列出有中心為本名額的單位，並按該名額由多至少排。選了家居為本，只列出有家居為本名額的單位。括號附註前面的數字仍算名額，例如「3（專為認知障礙症長者）」。選了全部，列出該區單位，按兩類名額相加由多至少排；空白的一類不計入，也不因此剔除單位。兩類都空白則排在最後。名額相同則保留該區 PDF 原本的次序。另可單選一項服務項目，預設全部。選了某一項，只保留該組列出這項的單位。「在正常服務時間以外提供的家居為本服務」在家居照顧和家居支援各算一項。頁面仍照錄來源原文。篩選時，中心為本「在正常服務時間以外提供的日間照顧服務」配對「在中心服務時間以外提供的日間照顧服務」，「陪同服務」配對「陪同接送服務」，其他「輔助科技產品租借服務」配對「輔助科技產品租用服務」。

可以剔選最多 3 項並排比較，並複製 WhatsApp 文字。文字以「根據我們了解，以下單位可提供服務而有較多服務名額，可查詢進一步了解／申請：」起首，其後只含已剔選單位的單位名稱、地址和電話。第一版沒有地圖。

`scripts/check_voucher_sources.py` 會下載上述社署 hub 頁，核對 18 區 PDF 連結有沒有新增、消失或換成新路徑，並對 hub 與已知 PDF 網址做 HTTP HEAD（HEAD 失敗才改為只讀標頭的 GET），比較 `Last-Modified`、`ETag` 和 `Content-Length`。基準寫在 `scripts/voucher-source-manifest.json`，網址來自 `src/data/voucher.json` 的 `sourcePage` 和 `districts[].pdfUrl`。不會下載 PDF 內容。這份檢查同社署名冊的 `scripts/check_sources.py`、搵輔助工具的 `scripts/check_mobility_sources.py` 分開，不會改寫 `scripts/source-manifest.json` 或 `scripts/mobility-source-manifest.json`。現時已加入每個平日約 21:00 的巡查，仍與另外兩份檢查分開。有變動時只通知負責人，提示考慮更新 `src/data/voucher.json`，不會自動更新資料或 Live。

```bash
python3 scripts/check_voucher_sources.py
python3 scripts/check_voucher_sources.py --write-manifest
```

預設巡查不會寫入。`--write-manifest` 只把目錄裡的 hub、區份 PDF 網址和今次讀到的標頭寫進自己那份基準。算有變動的情況：PDF 連結有增刪或換成新路徑、Content-Length 有變、Last-Modified 相差 60 秒或以上（即使 Content-Length 不變）、原本有可用標頭而今次變成 404 或讀取失敗，或標頭消失。基準已經記下某個網址讀不到，之後仍然讀不到，不算新的變動。Last-Modified 只差少於 60 秒而 Content-Length 不變，以及沒有可比較標頭，也不算有變動。

來源有兩處欄位不一致，頁面照錄數字，沒有改寫：大埔第 51 項西貢區社區中心，20 寫在家居為本欄，中心為本欄留空，同時列有中心為本及家居為本服務項目。屯門第 18 項仁愛堂(友愛)長者社區照顧服務劵日間護理單位，家居為本欄是「3（專為認知障礙症長者）」，家居照顧及家居支援欄留空。

## 限制

- 資料會過時。電話、地址和服務範圍以社署最新文件為準。公開頁「資料來源」顯示的是名冊最後重建的時間（香港時間），不是上次巡查時間，也不是 Live 發佈時間。名冊要重建並更新 Live 之後，網站上的內容才會改變。
- 對上結果不是福利審批，也不是法律意見。
- 街號分界，或名冊裡找不到的地名，要直接查來源文件。標了「唔喺本站名冊」的是公開地圖補查，不是本站名冊的命中。只選地區而列出的單位仍屬本站名冊。
- 請勿將本網站表述為社會福利署、醫院管理局或其他機構的官方產品。

## Origin 儲存庫名稱

程式和文件已用「搵服務 / Find Service」。若要把 Origin 儲存庫由 `ai-fun/an-lo-dui-kou` 改成 `ai-fun/find-service`，需要有儲存庫管理權限的人在 Origin 重新命名。這個環境未能代為完成改名。改名後把 git remote 指向新地址即可，不必改建置路徑。

## Run locally

```bash
npm install
npm run dev
```

Open <http://127.0.0.1:43123>. The live site is <https://find-service-wod.pages.dev> (`find-service.pages.dev` was already taken). The build still outputs the site root `/`. Find Service helps carers look up a subsidised elderly-service contact. An estate or building is treated as living at home, a hospital as medical social work, and a residential care home as an integrated family service centre. It is **not** an official Social Welfare Department, Hospital Authority, or agency site. Embedded data comes from the public SWD lists for elderly centres, medical social work units, integrated family service centres, and home support teams across Hong Kong. Matches are by place name, not a legal reading of street-number boundaries. Not legal or welfare advice. If a place is not in the bundled directory, the page may ask OpenStreetMap Nominatim for a district and labels those suggestions as outside this site's directory. `python3 scripts/check_sources.py` reports whether the public source links changed and whether a file behind the same URL was replaced, using HTTP Last-Modified, ETag, and Content-Length. The active light check runs each weekday evening (about 21:00 HKT) outside this repo, in that same style, including those HEAD headers for file-swap detection. A change notifies the owner only and never auto-rebuilds the directory or changes Live. The owner schedules further checks as needed. This repository does not define a cloud cron. `python3 -m unittest discover -s scripts -p 'test_*.py'` checks the comparison logic without contacting SWD. The sources section shows when the bundled directory was last rebuilt, in Hong Kong time (`rebuiltAt`), not when Live was published. `scripts/build_directory.py` writes that stamp on a real rebuild. It is not a last-check time and does not use HTTP Last-Modified from the source patrol. The directory on the site changes only after a rebuild and a Live update. `scripts/check_voucher_sources.py` is a separate check of the community-care voucher hub and its 18 district PDFs against `scripts/voucher-source-manifest.json`. It is now part of that weekday 21:00 run, still as a separate check. A change only notifies the owner and does not update `src/data/voucher.json` or Live.
