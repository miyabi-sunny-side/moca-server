# テスト

commit 前に手元で以下を通す。GitHub Actions は release の build と公開だけを行い、検査は走らせない。

- format・lint: `cargo fmt --check` と `cargo clippy --locked --all-targets --all-features -- -D warnings`
- サーバー側 (Rust): `cargo test` で各モジュールのユニットテストが走る。
  Linux の常駐プロセス制御テストは Rust の隔離された子プロセスを使う。
  通常の `cargo test` が `voicepeak-test-process` example もビルドする。
  単一 target のみを新規ビルドする場合は、先に `cargo build --example voicepeak-test-process` を実行する。
  同一 PID の再利用、出力破損、異常終了、キャンセル、通常 CLI への復帰を検証する。
- 常駐制御の入力プロトコル (Linux) は以下のコマンドで検証する。
  UTF-8・改行・空白を含む引数、途中 EOF、不正な個数・長さ・NUL を検証する。
  VOICEPEAK 本体を使った実機確認は [常駐制御](./voicepeak-resident.md) を参照。

  ```sh
  mkdir -p target
  c++ -std=c++17 -DMOCA_RESIDENT_TEST native/voicepeak_resident.cpp -o target/moca-resident-test
  target/moca-resident-test
  ```
- 読みの確認: 判断 (読みの比較・違う語の特定・直し方の選択・繰り返しの打ち切り) は `src/reading.rs` の
  単体テストが、生成 AI と合成・聞き取りを台本どおりに答える偽物に替えて確かめる。
  API の外側からの動きは `src/routes/reading/tests.rs` が、shell で書いた偽の VOICEPEAK・生成 AI・
  聞き取りコマンドで確かめる (偽 VOICEPEAK は渡された文を WAV の中身にし、偽の聞き取りがその文から音素を決める)。
  実物の VOICEPEAK・生成 AI・`bin/moca-hear` の音素認識は、この検証に含まない。
- 通知 listener: `bash tests/moca-listen.sh` で音量・プレイヤー選択・WAV 補正を検証する。
  `cargo test --locked` は、実 curl と一時 localhost SSE サーバーを使う出力検証も実行する。
  通知なしの接続、再接続、日時と出力先、keepalive、再生順序・成功・失敗、シグナル終了を確認する。
  player は shell stub で置き換えるため、実機の音声出力はこの検証に含まない。
  出力検証だけを実行する場合は `cargo test --locked --test moca_listen_output` を使う。
  配布物も同じテストで検証できる。対象 path を次のように指定する。

  ```sh
  MOCA_LISTENER_UNDER_TEST=/path/to/moca-listen cargo test --locked --test moca_listen_output
  ```

- クライアント側 (Svelte SPA): 画面の試験は jsdom の上で流す (browser を起こさない)。
  `client/` で `bun install --frozen-lockfile && bun run test` を実行すると、vitest が全テストを流す。
  バックエンド・VOICEPEAK は不要。サーバーの応答は `client/src/testing/server.ts` の偽物 (`fetch` の差し替え) が返し、
  音声の再生・通知の SSE も `client/src/testing/page.ts` の代役に替える。

## 画面の試験のカバレッジ

`client/src/page/*.test.ts`、ファイル名の番号が下記項目に対応:

1. 初回フォーカス: プロジェクト1件でもプロジェクト列先頭にフォーカスリングが出て、`j`/`k` が境界で停止しリングが消えないこと (`01-initial-focus`)
2. `l` ガード: プロジェクト未選択・0行プロジェクトでフォーカスがプロジェクト列に残ること (`02-l-guard`)
3. `h`/`l` 列切替、`Enter` でプロジェクトを開く、`Enter` で演技行のアコーディオン開閉 (アナ行は no-op、`Space` では開閉しない) (`03-columns-accordion`)
4. `yy` → `p`/`P`: ヤンク後のペーストで addLine (POST) と reorder (PUT) が正しい位置で発行されること (`04-yank-paste`)
5. `dd`: 確認なしで DELETE、フォーカスが次行 (末尾なら前行) へ追従、ヤンクレジスタから `p` で復元 (`05-dd-delete`)
6. `o`/`O`: 新規作成モーダルから正しい位置に挿入 (`06-new-line`)
7. `a`/`i`: 編集モーダルのキャレット位置 (末尾/先頭)、演技行の編集確定で `/analyze` 再実行 (`07-text-edit`)
8. `m`: アナ→演技は `/analyze`、演技→アナは ConfirmModal (`08-mode-toggle`)
9. `n`: メガホンの ON/OFF、SSE の接続中/接続済み表示、スリープ・ネットワーク復旧時の再接続 (`09-notify-megaphone`)
10. ガード: input フォーカス中・モーダル表示中・辞書タブではショートカットが発火しないこと (`10-guards`)
11. `Space`: フォーカス中の対象を再生/停止 (プロジェクト列＝通し再生・台本列＝単発)、再度押下で停止 (`11-space-play`)
12. `?`: ショートカット一覧モーダルを ? キー / フッターボタンから開閉、表示中は他ショートカット無効 (`12-help-modal`)
13. プロジェクト列の `a`/`i`: 未選択プロジェクトも含めタイトル編集、キャレット位置・PATCH 内容・一覧反映 (`13-project-rename`)
14. 作業タブ: タブ切替とショートカット無効、URL との同期 (リロード・直リンク・戻る)、偽の時計によるフェーズ遷移 (作業→休憩→「どうする?」で停止→ユーザーがもう1セット)、終了時のおつかれさま、節目・チャッター (独り言) の声かけ (`/say` への script JSON POST)、一時停止/再開の期限再計算、スリープ復帰の resync 潰し、LLM 声かけ (`/work/talk`) の成功経路と 502 フォールバック、おしゃべり「なし」(`14-work-tab`)
15. 辞書タブの vim 操作 (`15-dictionary-vim`)
16. 読みの確認: ヘッダーの耳のボタンで確認を流し、行ごとの元の文・生成 AI の読み・聞き取った読み・直した表記を表示、直しを外す、確かめ直す (`force`)、始められない時の理由、再生が行の id を `/say` へ渡す事、直した行の印 (`16-reading-check`)

## 画面の試験では担保できないため、リリース前に手動確認する項目

- ページをリロードした直後に `n` でメガホンが ON になり、通知音声が実際に再生されること (Safari 等の autoplay 制限下でも)
