document.addEventListener('DOMContentLoaded', () => {
    // HTML要素の取得
    const txtPlayers = document.getElementById('players');
    const txtGoals = document.getElementById('goals');
    const selectDensity = document.getElementById('density');
    const btnGenerate = document.getElementById('generate');
    const canvas = document.getElementById('amidaCanvas');
    const tableBody = document.querySelector('#resultTable tbody');
    const btnCopy = document.getElementById('copy');
    const btnSave = document.getElementById('save');

    // 内部データ保持用
    let players = [];
    let goals = [];
    let lineCount = 0;
    let horizontalLines = []; // { lineIndex, yRatio }
    let results = [];         // { player, goal }

    // 描画用の基本設定
    const BASE_LINE_SPACING = 80;  // 縦線同士の基準間隔(px)
    const PADDING_X = 60;          // 左右の最小余白(px)
    const TEXT_SPACE_TOP = 50;      // 上側（参加者名）の描画領域(px)
    const TEXT_SPACE_BOTTOM = 50;   // 下側（ゴール名）の描画領域(px)

    // ローカルストレージから前回の入力を復元
    if (localStorage.getItem('amida_players')) txtPlayers.value = localStorage.getItem('amida_players');
    if (localStorage.getItem('amida_goals')) txtGoals.value = localStorage.getItem('amida_goals');
    if (localStorage.getItem('amida_density')) selectDensity.value = localStorage.getItem('amida_density');

    // イベントリスナー登録
    btnGenerate.addEventListener('click', generateAmida);
    btnCopy.addEventListener('click', copyTextResult);
    btnSave.addEventListener('click', saveAsPNG);

    // あみだくじ生成メイン処理
    function generateAmida() {
        // 入力値のパース（空行を除外）
        players = txtPlayers.value.split('\n').map(s => s.trim()).filter(s => s !== '');
        goals = txtGoals.value.split('\n').map(s => s.trim()).filter(s => s !== '');

        if (players.length < 2) {
            alert('参加者は2人以上入力してください。');
            return;
        }

        // 項目数を揃える（足りない方を自動補完）
        lineCount = Math.max(players.length, goals.length);
        while (players.length < lineCount) players.push(`参加者${players.length + 1}`);
        while (goals.length < lineCount) goals.push(`ゴール${goals.length + 1}`);

        // ローカルストレージに現在の設定値を記憶
        localStorage.setItem('amida_players', txtPlayers.value);
        localStorage.setItem('amida_goals', txtGoals.value);
        localStorage.setItem('amida_density', selectDensity.value);

        // 横線のランダム生成とシミュレーション
        buildHorizontalLines();
        runSimulation();

        // 画面上の描画・更新
        setupCanvasSize(canvas);
        drawAmida(canvas);
        updateResultTable();
    }

    // 横線の組み立て
    function buildHorizontalLines() {
        horizontalLines = [];
        const density = selectDensity.value;

        // 密度設定に基づく基本ステップ（階層）数
        let steps = 12;
        if (density === '少ない') steps = 7;
        if (density === '多い') steps = 22;

        // 人数が多くなると線がスカスカになるのを防ぐためのスケール調整
        if (lineCount > 6) {
            steps = Math.floor(steps * (lineCount / 4));
        }
        steps = Math.min(steps, 500); // 描画負荷上限の安全ブレーキ

        // 各階層にランダムに横線を引く
        for (let s = 0; s < steps; s++) {
            const yRatio = (s + 1) / (steps + 1); // 0〜1の間の高さ比率

            for (let i = 0; i < lineCount - 1; i++) {
                if (Math.random() < 0.45) { // 線を引く確率（約45%）
                    // 隣接・重複チェック（同一高さで線が連続・重複するのを防ぐ）
                    const hasLeftEdge = horizontalLines.some(l => l.lineIndex === i - 1 && Math.abs(l.yRatio - yRatio) < 0.005);
                    const hasSelfEdge = horizontalLines.some(l => l.lineIndex === i && Math.abs(l.yRatio - yRatio) < 0.005);

                    if (!hasLeftEdge && !hasSelfEdge) {
                        horizontalLines.push({ lineIndex: i, yRatio: yRatio });
                    }
                }
            }
        }
        // 上からトレースできるようにyRatioの昇順でソート
        horizontalLines.sort((a, b) => a.yRatio - b.yRatio);
    }

    // あみだのトレースシミュレーション
    function runSimulation() {
        results = [];
        for (let i = 0; i < lineCount; i++) {
            let currentLine = i;

            // 全ての横線を上から順に辿る
            for (let line of horizontalLines) {
                if (line.lineIndex === currentLine) {
                    currentLine++; // 右に移動
                } else if (line.lineIndex === currentLine - 1) {
                    currentLine--; // 左に移動
                }
            }
            results.push({
                player: players[i],
                goal: goals[currentLine]
            });
        }
    }

    // CSSのサイズ（width: 100%）に合わせて、大人数でも Canvas がボヤけないよう解像度を調整する関数
    function setupCanvasSize(tgtCanvas) {
        // 必要となる本来の最小横幅を計算
        const requiredWidth = (lineCount - 1) * BASE_LINE_SPACING + PADDING_X * 2;
        // 画面上の実際の表示幅を取得（未描画時はcontainer依存になるため保険としてwindow幅も参照）
        const displayWidth = tgtCanvas.clientWidth || tgtCanvas.parentElement.clientWidth || 800;
        
        // 人数が多くて画面幅に収まらない、または解像度を保つためにバッファサイズを最適化
        tgtCanvas.width = Math.max(requiredWidth, displayWidth);
        tgtCanvas.height = 600; // style.cssのheight指定に合わせる
    }

    // Canvasへのあみだくじ描画処理
    function drawAmida(tgtCanvas) {
        const ctx = tgtCanvas.getContext('2d');
        const w = tgtCanvas.width;
        const h = tgtCanvas.height;

        // 背景クリア（白）
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);

        const amidaHeight = h - TEXT_SPACE_TOP - TEXT_SPACE_BOTTOM;
        const topY = TEXT_SPACE_TOP;
        const bottomY = topY + amidaHeight;

        // 線自体の描画幅を人数に応じて自動調整（100人などの場合は等間隔に詰める）
        const dynamicSpacing = (w - PADDING_X * 2) / (lineCount - 1 || 1);

        // 描画スタイル
        ctx.strokeStyle = '#333333';
        ctx.lineWidth = 2;
        ctx.fillStyle = '#1f4e79';
        ctx.font = '14px "Yu Gothic", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        // 1. 縦線とテキストの描画
        for (let i = 0; i < lineCount; i++) {
            const x = PADDING_X + (i * dynamicSpacing);

            // 縦線
            ctx.beginPath();
            ctx.moveTo(x, topY);
            ctx.lineTo(x, bottomY);
            ctx.stroke();

            // 長すぎるテキストのクリッピング処理（枠からはみ出さないように制限）
            const maxTextWidth = Math.max(30, dynamicSpacing - 6);
            const cleanPlayer = truncateText(ctx, players[i], maxTextWidth);
            const cleanGoal = truncateText(ctx, goals[i], maxTextWidth);

            // 参加者名（上部）
            ctx.fillText(cleanPlayer, x, topY - 20);
            // ゴール（下部）
            ctx.fillStyle = '#333333';
            ctx.fillText(cleanGoal, x, bottomY + 20);
            ctx.fillStyle = '#1f4e79'; // 色を戻す
        }

        // 2. 横線の描画
        ctx.strokeStyle = '#555555';
        for (let line of horizontalLines) {
            const xStart = PADDING_X + (line.lineIndex * dynamicSpacing);
            const xEnd = xStart + dynamicSpacing;
            const y = topY + (line.yRatio * amidaHeight);

            ctx.beginPath();
            ctx.moveTo(xStart, y);
            ctx.lineTo(xEnd, y);
            ctx.stroke();
        }
    }

    // 文字列切り詰め関数
    function truncateText(ctx, text, maxWidth) {
        let width = ctx.measureText(text).width;
        if (width <= maxWidth) return text;

        let txt = text;
        while (width > maxWidth && txt.length > 0) {
            txt = txt.slice(0, -1);
            width = ctx.measureText(txt + '...').width;
        }
        return txt + '...';
    }

    // 結果テーブルの表示更新
    function updateResultTable() {
        tableBody.innerHTML = '';
        results.forEach(res => {
            const tr = document.createElement('tr');
            const tdPlayer = document.createElement('td');
            const tdGoal = document.createElement('td');

            tdPlayer.textContent = res.player;
            tdGoal.textContent = res.goal;

            tr.appendChild(tdPlayer);
            tr.appendChild(tdGoal);
            tableBody.appendChild(tr);
        });
    }

    // クリップボードに結果テキストをコピー
    function copyTextResult() {
        if (results.length === 0) {
            alert('最初にあみだくじを生成してください。');
            return;
        }
        const textToCopy = results.map(r => `${r.player} ➔ ${r.goal}`).join('\n');
        navigator.clipboard.writeText(textToCopy).then(() => {
            alert('結果一覧をクリップボードにコピーしました！');
        }).catch(() => {
            alert('コピーに失敗しました。');
        });
    }

    // あみだ（Canvas）＋結果（Table風描画）を1枚に結合したPNG画像の生成と保存
    function saveAsPNG() {
        if (results.length === 0) {
            alert('最初にあみだくじを生成してください。');
            return;
        }

        // 出力用の一時的な仮想Canvasを作成
        const exportCanvas = document.createElement('canvas');
        const eCtx = exportCanvas.getContext('2d');

        const amidaWidth = canvas.width;
        const amidaHeight = canvas.height;

        // 結果一覧表のCanvas描画レイアウト定義
        const rowHeight = 36;
        const headerHeight = 40;
        const tableMarginTop = 40;
        const tableWidth = Math.min(600, Math.max(400, amidaWidth * 0.6)); 
        const totalTableHeight = headerHeight + (results.length * rowHeight) + 60;

        // 全体出力画像の幅と高さを確定
        const exportWidth = Math.max(amidaWidth, tableWidth + 100);
        const exportHeight = amidaHeight + tableMarginTop + totalTableHeight;

        exportCanvas.width = exportWidth;
        exportCanvas.height = exportHeight;

        // 背景を完全な白色で初期化
        eCtx.fillStyle = '#ffffff';
        eCtx.fillRect(0, 0, exportWidth, exportHeight);

        // 1. 上部にあみだくじ部分をコピー描画
        const amidaOffsetX = (exportWidth - amidaWidth) / 2;
        eCtx.drawImage(canvas, amidaOffsetX, 0);

        // 2. 下部に結果一覧表をスタイルを合わせてマージ描画
        const tableStartX = (exportWidth - tableWidth) / 2;
        const tableStartY = amidaHeight + tableMarginTop;

        // セクションタイトル
        eCtx.fillStyle = '#1f4e79';
        eCtx.font = 'bold 18px "Yu Gothic", sans-serif';
        eCtx.textAlign = 'center';
        eCtx.textBaseline = 'top';
        eCtx.fillText('結果一覧', exportWidth / 2, tableStartY);

        const currentTableTop = tableStartY + 35;

        // テーブルヘッダー (CSSの #2f80ed スタイルを再現)
        eCtx.fillStyle = '#2f80ed';
        eCtx.fillRect(tableStartX, currentTableTop, tableWidth, headerHeight);
        
        eCtx.fillStyle = '#ffffff';
        eCtx.font = 'bold 15px "Yu Gothic", sans-serif';
        eCtx.textBaseline = 'middle';
        eCtx.fillText('参加者', tableStartX + (tableWidth * 0.25), currentTableTop + (headerHeight / 2));
        eCtx.fillText('ゴール', tableStartX + (tableWidth * 0.75), currentTableTop + (headerHeight / 2));

        // データ行のレンダリング
        eCtx.font = '14px "Yu Gothic", sans-serif';
        results.forEach((res, idx) => {
            const rowY = currentTableTop + headerHeight + (idx * rowHeight);

            // セル枠線
            eCtx.strokeStyle = '#dddddd';
            eCtx.lineWidth = 1;
            eCtx.strokeRect(tableStartX, rowY, tableWidth, rowHeight);
            
            // 中央のセパレーター線
            eCtx.beginPath();
            eCtx.moveTo(tableStartX + (tableWidth * 0.5), rowY);
            eCtx.lineTo(tableStartX + (tableWidth * 0.5), rowY + rowHeight);
            eCtx.stroke();

            // テキストの流し込み（はみ出し自動省略）
            eCtx.fillStyle = '#333333';
            const drawPlayer = truncateText(eCtx, res.player, (tableWidth * 0.5) - 20);
            const drawGoal = truncateText(eCtx, res.goal, (tableWidth * 0.5) - 20);

            eCtx.fillText(drawPlayer, tableStartX + (tableWidth * 0.25), rowY + (rowHeight / 2));
            eCtx.fillText(drawGoal, tableStartX + (tableWidth * 0.75), rowY + (rowHeight / 2));
        });

        // PNGファイルのダウンロードを擬似クリックで実行
        const downloadLink = document.createElement('a');
        downloadLink.download = 'amida_result_all.png';
        downloadLink.href = exportCanvas.toDataURL('image/png');
        downloadLink.click();
    }
});