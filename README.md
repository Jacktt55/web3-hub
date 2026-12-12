# Web3 Hub

A unified Web3 web application — **Crypto & DeFi**, **NFT Utility & Showcase**,
and **Web3 Security Tools** — in one clean interface, without UI clutter.

Built with **React 19 + TypeScript (strict) + Vite + Tailwind CSS v4 +
Lucide React**.

## Quick start

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # tsc + vite build → dist/
npm run preview  # serve the production build locally
```

## Architecture

```
src/
├── main.tsx                 # entry — StrictMode + App
├── App.tsx                  # view-state router + layout shell + toasts
├── index.css                # Tailwind v4 theme (Inter / JetBrains Mono,
│                            # NexaVault dark palette #0B0E14 / #151A23)
├── types/index.ts           # shared strict models: chains, gas,
│                            # yield pools, live tx/NFT, approvals, View
├── lib/
│   ├── format.ts            # USD / compact / pct / address / time helpers
│   └── router.ts            # the 5 views: Overview, Crypto & DeFi,
│                            # NFT Hub, Security Scanner, Activity
├── data/                    # public reference data only (no personal
│   ├── tokens.ts            #   data, no seeds): chain metadata
│   └── defi.ts              # yield-pool risk/APY helpers
├── components/
│   ├── layout/              # Sidebar, Topbar, DetailDrawer, Toast
│   └── ui/                  # SkeletonCard, Tooltip, Badge, CopyAddressButton
└── features/
    ├── crypto/              # PortfolioTable, GasTracker, YieldGrid
    ├── nft/                 # NftGrid (live), NftLookup
    └── security/            # ContractScanner, ApprovalList
```

### Design decisions

- **No external router.** Views are typed state (`View` union) with a single
  source of truth in `src/lib/router.ts` — simpler than react-router for a
  5-view app, and fully type-checked.
- **Strict TypeScript everywhere.** `strict: true`, `noUnusedLocals`,
  `noUnusedParameters`, `verbatimModuleSyntax` (use `import type`),
  `erasableSyntaxOnly` (union types instead of enums).
- **Pillars are isolated.** Each feature module only imports from
  `src/types`, `src/data`, `src/lib`, and `src/components/ui` — never from
  another feature.
- **Public tool, no personal data.** The app has no default wallet and
  no seeded holdings, gallery, approvals, or activity. Every visitor
  enters their own address; wallet-scoped reads (balances, approvals)
  only run for that address. There is no seed/demo/mock data anywhere:
  balances, gas, yields, NFTs, and activity are all read live
  on-chain (public RPCs, DefiLlama, Blockscout), and surfaces that
  cannot be read show honest loading/error states.
- **Dark-only NexaVault theme.** Background `#0B0E14`, surface `#151A23`,
  border `#232A3B`, accent blue `#3B82F6` → cyan `#06B6D4`, Inter for UI,
  JetBrains Mono for numbers/addresses.

## Phase 1 — done

- Project scaffold, Tailwind v4 config, strict TS, typed data schemas.
- Layout shell + 5 views wired to real (seed) data; `npm run build`
  compiles with zero errors.

## Phase 2 — done (2026-11-19)

**Live di https://jacktt55.github.io/trashvault/** — repo `Jacktt55/trashvault`, commit `f1c4157`, branch `gh-pages` (base `/trashvault/`).

- `src/lib/rpc.ts`: JSON-RPC client tanpa dependensi (rotasi endpoint per chain, eth_call/getBalance/getCode/gasPrice/estimateGas, encode/decode ABI minimal, selector hardcode).
- `src/lib/live.ts`: CoinGecko harga + perubahan 24j; gas `eth_gasPrice` (transfer 21k / swap 150k gas → USD); DefiLlama yields (top 12, risiko/kategori diturunkan dari APY, dilabeli); `fetchNftMetadata` via tokenURI on-chain → metadata → image (untuk "Cek NFT" — kontrak + token ID apa pun yang dimasukkan pengunjung); `fetchNativeBalances` — saldo native per chain untuk alamat pengunjung; `fetchLiveApprovals` — allowance on-chain untuk watchlist token × spender (kosong = wallet benar-benar bersih); `scanContractLive` — eth_getCode + Sourcify v2 (v1 hanya verifikasi & bytecode, bukan simulasi honeypot); `prepareRevokeTx` — **preview saja, tidak ada yang sign/broadcast**.
- `src/hooks/useLiveData.ts`: polling harga 30 dtk · gas 15 s · yield 5 mnt · approval 60 dtk · saldo native 60 dtk. Pembacaan berbasis wallet (approval, saldo) hanya jalan kalau pengunjung sudah memasukkan alamat. Gagal fetch = nilai lama/seed dipertahankan, app tidak pernah blank.
- `TxPreviewModal`: chain, from, to, fungsi, value, estimasi gas, fee, calldata + tombol "Salin ringkasan" — preview saja, eksekusi dari wallet pengunjung sendiri.
- **Wallet pengunjung (2026-11-19):** pill wallet di Topbar membuka modal "Connect Wallet" — ketik alamat EVM apa pun, saldo native (BSC/ETH/Base/Arbitrum/Polygon) dicek on-chain sebagai konfirmasi, alamat tersimpan di localStorage browser pengunjung saja. Tidak ada wallet default, tidak ada koneksi wallet / tanda tangan.
- **Anti-clutter layout shell (2026-11-19 ~17:10 WIB, commit 22e7f19):** sidebar 240px (w-60) dengan 5 link saja + Docs/Settings di footer kompak (toast "segera hadir"); topbar gas pill ETH/Base/Arbitrum; `tabular-nums` global di `body`; `<SkeletonRow />` baru + skeleton saat approval pertama dibaca & saat scanner memindai; nilai KPI responsif (text-base → xl:text-2xl) supaya tidak terpotong di 375px. Verifikasi headless: 1440px & 375px OK — sidebar jadi drawer di mobile, gas pill tersembunyi di layar kecil, tidak ada overflow horizontal.
- **Pembersihan untuk publik (2026-11-19 ~17:21 WIB, commit b960f56):** Web3 Hub adalah web publik, bukan alat pribadi — semua data pribadi dihapus dari kode dan dari situs live: AUGENT (status pool + claim), alamat wallet default, snapshot portofolio, galeri NFT pribadi, daftar approval contoh, audit kontrak contoh, dan riwayat aktivitas. Diganti: tidak ada wallet default (pengunjung memasukkan alamatnya sendiri), "Cek NFT" publik (kontrak + token ID apa pun), saldo native dibaca live untuk alamat pengunjung, Activity menjadi tautan explorer, dan mint pass hanya 1 demo yang jelas berlabel demo.
- Verifikasi: build 0 error; render lokal di path `/web3-hub/` terverifikasi headless — status LIVE muncul begitu satu sumber live menjawab; di sandbox, CoinGecko/DefiLlama/gas RPC terblokir sehingga tampil snapshot, tapi approval RPC lolos dan status jadi LIVE. URL live dicek via curl: HTTP 200, judul + asset benar, JS live berisi string CoinGecko/DefiLlama/eth_gasPrice/Sourcify. Screenshot URL live dari sandbox tidak bisa (proxy blokir headless shell), render lokal adalah buktinya.

## Phase 3 — Overview & Crypto workspace (2026-11-19)

- **Overview KPI row (4 kartu):** Total Net Worth (jumlah saldo pengunjung × harga live), 24h Portfolio Change (perubahan tertimbang portofolio), Estimated Annual Yield / APY (pool terbaik saat ini), Security Health Score (100 dikurangi penalti approval berisiko dari watchlist live). Tanpa wallet, kartu portofolio menampilkan "—" + ajakan memasukkan wallet.
- **Tabbed workspace di Crypto & DeFi (tanpa scroll vertikal panjang):** Tab 1 Token Portfolio — tabel Asset, Chain Badge, Price, Balance, Value, 24h %; toggle "Hide small balances (<$10)" + filter instan dari search Topbar; baris = saldo native (5 chain EVM) + saldo ERC-20 watchlist (USDT BSC, USDC ETH, WETH ETH, via `balanceOf`). Tab 2 DeFi Yield & Risk Comparator — grid 3 kolom; tiap kartu: protokol, pasangan aset, APY, TVL, badge audit (`Audited • Low Risk` hijau / `Unaudited • Medium Risk` amber — gabungan daftar protokol utama beraudit + risiko turunan APY, dijelaskan di footnote) + kalkulator deposit interaktif (estimasi hasil/tahun & /bulan).
- **Progressive disclosure:** klik baris token atau kartu pool membuka `<DetailDrawer />` — alamat kontrak lengkap (salin), ringkasan audit, dan kontrol simulasi swap/stake (bukan transaksi).
- **Tooltip `?` (hover + klik, untuk sentuh):** APY (di KPI), TVL (di header comparator), Gas Fee (di header Gas Tracker) — penjelasan bahasa sederhana, maks. 2 kalimat.
- **Transisi skeleton 800ms** saat ganti tab atau klik "Segarkan" di Topbar; semua angka `tabular-nums`.
- Catatan jujur: chain badge Solana ada di data referensi, tapi tabel portofolio hanya menampilkan chain EVM — alamat Solana berformat base58, tidak bisa dibaca dari alamat EVM pengunjung.

## Phase 4 — NFT Hub, Security Scanner, Activity (2026-11-19)

- **NFT Hub — sub-tab:** My Collection = grid 1:1 ketat (`grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5`), 8 item demo dengan artwork SVG generatif deterministik (data URI, `aspect-square object-cover` — tidak pernah ada gambar rusak). Kartu hanya menampilkan artwork, judul, nama koleksi, floor price; klik membuka `<DetailDrawer />` (traits, rarity rank, token ID). Koleksi demo berlabel jelas; NFT asli pengunjung tetap dicek lewat "Cek NFT" di bawah grid. Event & Utility Mint = 2 kartu pass demo (Genesis Pass + Nexus Summit 2026 VIP) dengan tombol "Mint (Simulasi)" — hanya menambah penghitung lokal + progress bar suplai, plus toast konfirmasi simulasi; tidak ada kontrak/transaksi.
- **Security Scanner — Contract Risk Checker:** search bar (pilih chain + tempel alamat) + tombol contoh (USDT BSC, USDC Ethereum, WBNB BSC). Pemeriksaan live: bytecode + Sourcify v2 + `owner()` via RPC, plus GoPlus token_security (API publik tanpa key) untuk honeypot, buy/sell tax %, likuiditas, dan ownership. Hasil sebagai pill hijau/merah/amber; yang tidak bisa diverifikasi tampil "Tidak diketahui" (abu-abu), bukan tebakan. Likuiditas = bagian holder teratas yang terkunci (data GoPlus); ownership renounced = `owner()` mengembalikan 0x000…000. Wallet Approval Manager = tabel approval live pengunjung; klik Revoke menyiapkan preview + toast konfirmasi (eksekusi tetap preview-only — tidak ada signing di aplikasi).
- **Activity Log:** riwayat contoh (demo, berlabel jelas) dengan filter All/Swap/Mint/Stake/Revoke, hash terpotong (`0x8f3a21…8d6c0`), dan pill status (Berhasil/Tertunda/Gagal). Riwayat asli pengunjung tetap lewat tautan explorer di bawah log.
- Verifikasi: build 0 error; screenshot headless 1440px (NFT collection, NFT mint, Security, Activity) + 375px OK. GoPlus terverifikasi via curl dari VM (USDT BSC: honeypot 0, tax 0/0, owner aktif) — di sandbox headless, fetch eksternal terblokir sehingga pill GoPlus tampil "Tidak diketahui" sampai dibuka di browser asli.

## Phase 5 — Konektivitas wallet asli + cache rate-limit + audit anti-clutter (2026-11-19)

- **wagmi + viem (`src/lib/wagmi.ts`):** tombol Connect Wallet kini menawarkan koneksi wallet asli — MetaMask / wallet browser (injected, tanpa key) dan WalletConnect (hanya bila `VITE_WALLETCONNECT_PROJECT_ID` di-set; tanpa itu opsinya disembunyikan dan README mencatat cara mengaktifkannya — project id tidak pernah dikarang). Setelah terhubung, aplikasi membaca alamat, chain ID, dan saldo native asli dari wallet (`useAccount`, `useBalance`) dan menampilkannya di pill Topbar (mis. `Ethereum · 0x1234…5678`) + toast konfirmasi. Mode demo (ketik alamat EVM apa pun) tetap ada sebagai fallback bila tidak ada wallet terpasang. Tetap read-only: tidak ada signing, tidak ada transaksi dari aplikasi.
- **Harga + gas dengan fallback cache:** harga CoinGecko kini mencakup **ARB** (BTC, ETH, BNB, SOL, USDT, ARB) di panel Harga Live. Setiap harga/gas yang berhasil diambil disimpan di localStorage (`web3hub-cache-prices` TTL 15 mnt, `web3hub-cache-gas` TTL 10 mnt); saat endpoint menjawab 429 / offline, aplikasi memakai cache dan menampilkan badge **Cache** (amber) di Harga Live, Gas Tracker, dan status header — bukan diam-diam menampilkan snapshot lama sebagai data live.
- **Audit anti-clutter (diukur, bukan ditebak):** skrip audit mengukur `document.documentElement.scrollWidth` vs `innerWidth` di semua 5 view pada 375px dan 1440px — **nol overflow horizontal di semua view**; nol error console di semua view; build 0 error TypeScript. Satu temuan diperbaiki: popover tooltip `?` yang tersembunyi (`opacity-0`) ternyata tetap melebarkan halaman 35px di 375px (Overview + Crypto) — popover kini hanya dirender saat dibuka, dan posisinya membalik ke sisi trigger agar tidak keluar viewport. Semua alamat/hash tetap terpotong (`0x1234…5678`) atau `break-all` — tidak ada hex mentah yang menembus batas kartu/tabel. Tabel Activity (`min-w-[720px]`) memang sengaja scroll horizontal di dalam `overflow-x-auto`, bukan overflow halaman.
- Catatan jujur: bundle naik dari ~329 KB ke ~523 KB (gzip ~155 KB) karena wagmi+viem — Vite memberi peringatan ukuran chunk, bukan error; masih wajar untuk aplikasi web.

## Phase 6 — Live APIs: DefiLlama, gas viem, revoke nyata, Alchemy (2026-11-19)

- **Gas via viem (`src/lib/viemClients.ts`):** harga gas native kini dibaca lewat `viem` `getGasPrice()` dari RPC publik (`eth.llamarpc.com`, `mainnet.base.org`, `arb1.arbitrum.io` + fallback BSC/Polygon yang sudah ada). WalletModal kini punya **ganti network** (Ethereum 1, BSC 56, Base 8453, Arbitrum 42161, Polygon 137) lewat wagmi `useSwitchChain` — chain aktif ditandai, switching gagal menampilkan pesan ramah. Mode demo tetap ada.
- **Harga + yield DefiLlama (`src/lib/live.ts`, `src/lib/cache.ts`):** harga live kini dari `coins.llama.fi` (BTC, ETH, BNB, SOL, USDT, POL, ARB — tanpa key); perubahan 24j dari CoinGecko best-effort, dan CoinGecko juga jadi fallback penuh bila DefiLlama down dan cache kosong. Yield dari `yields.llama.fi/pools`, difilter ke **Ethereum / Arbitrum / Base dengan TVL > $5M**, top 12 by APY. Kedua endpoint dibungkus **cache localStorage 60 detik** (`cachedFetchJson`) supaya refresh/tab-switch tidak spam API; bila fetch gagal, cache lama tetap disajikan.
- **Revoke nyata (`src/App.tsx`, `TxPreviewModal.tsx`):** tombol Revoke di Wallet Approvals kini membuka preview seperti biasa — dan bila wallet asli terhubung, modal menampilkan tombol **"Kirim revoke dari wallet"** yang mengirim `approve(spender, 0)` via wagmi `writeContract` (viem `erc20Abi`). Wallet tetap meminta tanda tangan terakhir; status pending → confirming → sukses (hash + tautan explorer) ditampilkan di modal, dan daftar approval di-refresh otomatis setelah receipt. Bila chain wallet tidak cocok dengan chain approval, aplikasi meminta ganti network dulu. Mode demo tetap preview-only.
- **Alchemy (`src/lib/alchemy.ts`, `useLiveData`):** bila wallet asli terhubung **dan** `VITE_ALCHEMY_API_KEY` ada (env var Vercel), portfolio membaca saldo ERC-20 asli via `alchemy_getTokenBalances` (+ metadata) dan NFT Hub menampilkan NFT asli via `getNFTsForOwner` (chain aktif: eth/base/arb/polygon/bnb), dengan gambar asli + fallback SVG generatif bila gambar gagal. Tanpa wallet terhubung atau tanpa key, aplikasi jatuh kembali ke watchlist RPC + grid demo — tanpa error, tanpa blank.
- **Verifikasi:** `npm run build` 0 error TypeScript; audit anti-clutter ulang — nol overflow horizontal di semua 5 view pada 375px dan 1440px (kecuali tabel Activity yang memang scroll internal by design), nol error console; bundle naik ke ~716 KB (gzip ~214 KB) karena writeContract + Alchemy — peringatan chunk Vite saja.
- Catatan jujur: kunci Alchemy hanya ada di env var Vercel, bukan di build lokal — jadi fitur Alchemy aktif di `trashvault.vercel.app`, bukan di screenshot sandbox (di sana grid demo yang tampil). Kunci tidak pernah ditulis ke file/repo/chat.

## Deploy (GitHub Pages) — done

```bash
npm run build
npx -y gh-pages -d dist   # push dist/ ke branch gh-pages
gh api -X POST repos/Jacktt55/trashvault/pages -f source[branch]=gh-pages -f source[path]=/
# base sudah '/trashvault/' di vite.config.ts
# Live: https://jacktt55.github.io/trashvault/
```
